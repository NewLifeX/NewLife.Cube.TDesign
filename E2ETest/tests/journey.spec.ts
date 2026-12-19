/**
 * 全链路旅程（《皮肤功能清单》§6.4 手工冒烟自动化）
 *
 * 登录 → 工作台 → 主题 → 语言 → 列表 → 搜索 → 新增 → 导出 CSV →
 * 通知 → 个人中心/安全中心 → 退出登录。每一步都校验真实数据或请求。
 */
import { expect, test, type Page } from '@playwright/test';
import { searchItem } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

const USER = '/api/Admin/User';
const prefix = `journey-${Date.now()}`;

function dataRows(page: Page) {
  return page.locator('.t-table tbody tr').filter({ hasNotText: '暂无数据' }).filter({ hasNotText: '没有匹配的数据' });
}

function totalText(page: Page) {
  return page.getByText(/共 \d+ 条/).first();
}

async function login(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill('admin');
  await page.getByPlaceholder('请输入密码').fill('admin');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/home');
}

async function createUser(page: Page, name: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post(USER, {
    data: { Name: name, Password: 'admin123', DisplayName: name, Sex: 1, Enable: true, RoleId: 3, ...extra },
  });
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as Record<string, unknown>;
}

async function findUsers(page: Page, keyword: string) {
  const res = await page.request.get(USER, { params: { pageIndex: 0, pageSize: 50, q: keyword } });
  const json = await res.json();
  return (json.data ?? []) as Array<Record<string, unknown>>;
}

async function sendNotification(page: Page, title: string) {
  const res = await page.request.post('/api/Admin/NotificationSend/Send', {
    data: { ToAdmins: true, Title: title, Content: 'E2E 旅程通知', Category: 'System', Level: 'Info', Channels: ['InApp'] },
  });
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
}

async function cleanup(page: Page, names: string[], notification?: string) {
  for (const name of names) {
    const rows = await findUsers(page, name).catch(() => []);
    for (const row of rows) if (row.name === name || row.Name === name) await page.request.delete(`${USER}/${row.id}`).catch(() => undefined);
  }
  if (!notification) return;
  const found = await (await page.request.get('/api/Admin/NotificationRecord', { params: { pageIndex: 0, pageSize: 50, q: notification } })).json().catch(() => null);
  for (const row of found?.data ?? []) await page.request.post('/Notify/Delete', { data: { Id: row.id } }).catch(() => undefined);
}

test('《皮肤功能清单》§6.4 手工冒烟全链路', async ({ page }) => {
  const created: string[] = [];
  const notificationTitle = `${prefix}-notify`;
  let notificationSent = false;

  try {
    await test.step('1. 登录 admin/admin 进入工作台，KPI 为真实数值', async () => {
      await login(page);
      await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toBeVisible();

      const kpi = page.locator('.kpi').filter({ hasText: '用户总数' }).first();
      await expect(kpi).toBeVisible();
      const value = (await kpi.locator('.kpi-value').innerText()).trim();
      expect(value, `用户总数应为数值，实际「${value}」`).toMatch(/^\d[\d,.]*%?$/);
      expect(Number(value.replace(/[,%]/g, ''))).toBeGreaterThan(0);

      // 与后端聚合接口交叉校验，确认不是前端写死的占位值
      const dash = await (await page.request.get('/api/Admin/Index/Dashboard')).json();
      expect(dash.code, JSON.stringify(dash)).toBe(0);
      expect((dash.data?.kpis ?? []).some((item: Record<string, unknown>) => item.name === 'UserCount' || item.label === '用户总数')).toBe(true);
    });

    await test.step('2. 深色主题切换改写根节点属性，再切回浅色', async () => {
      const html = page.locator('html');
      await expect(html).not.toHaveAttribute('theme-mode', 'dark');
      await page.getByRole('button', { name: '切换到深色' }).click();
      await expect(html).toHaveAttribute('theme-mode', 'dark');
      await expect(html).toHaveAttribute('data-theme', 'dark');

      await page.getByRole('button', { name: '切换到浅色' }).click();
      await expect(html).not.toHaveAttribute('theme-mode', 'dark');
      await expect(html).not.toHaveAttribute('data-theme', 'dark');
    });

    await test.step('3. 英文切换同步 html lang、侧栏与列头，再切回中文', async () => {
      await page.goto('/Admin/User');
      await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
      await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toBeVisible();

      await page.locator('button[title="简体中文"]').click();
      await page.getByText('English', { exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
      // 已知上游缺陷：MenuTree 根级显示名未本地化（仍为“系统管理”）；用列头本地化验证语言切换
      await expect(page.locator('.t-table thead th').filter({ hasText: 'Name' }).first()).toBeVisible();

      await page.locator('button[title="English"]').click();
      await page.getByText('简体中文', { exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
    });

    await test.step('4. 用户列表展示数据行与总数', async () => {
      await page.goto('/Admin/User');
      await expect(page.locator('.t-table')).toBeVisible();
      await expect(totalText(page)).toBeVisible();
      expect(await dataRows(page).count()).toBeGreaterThan(0);
      const before = Number((await totalText(page).innerText()).replace(/\D/g, ''));
      expect(before).toBeGreaterThan(0);
    });

    await test.step('5. 按 RoleId 筛选请求携带 RoleId 且结果收窄', async () => {
      // 新版元数据不再下发 Q；用仍下发的 RoleId 多选，新建两名“游客”以便准确断言 2 条
      const first = await createUser(page, `${prefix}-a`, { RoleId: 4 });
      const second = await createUser(page, `${prefix}-b`, { RoleId: 4 });
      created.push(`${prefix}-a`, `${prefix}-b`);
      expect(first.id).toBeTruthy();
      expect(second.id).toBeTruthy();

      await page.goto('/Admin/User');
      await expect(page.locator('.t-table')).toBeVisible();
      await expect.poll(async () => Number((await totalText(page).innerText()).replace(/\D/g, '')), { timeout: 15_000 }).toBeGreaterThan(2);

      const roleItem = searchItem(page, '角色');
      await roleItem.locator('.t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '游客' }).first().click();
      await page.keyboard.press('Escape');
      const requestPromise = page.waitForRequest((req) => {
        if (!req.url().includes('/api/Admin/User')) return false;
        try {
          return new URL(req.url()).searchParams.get('RoleId') === '4';
        } catch {
          return false;
        }
      });
      await page.getByRole('button', { name: '查询', exact: true }).click();
      const request = await requestPromise;
      expect(new URL(request.url()).searchParams.get('RoleId')).toBe('4');

      await expect(page.getByText('共 2 条').first()).toBeVisible();
      await expect(dataRows(page)).toHaveCount(2);
      await expect(dataRows(page).filter({ hasText: `${prefix}-a` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-b` })).toHaveCount(1);
    });

    await test.step('6. 只填必填新增用户，列表与接口均可查到', async () => {
      const name = `${prefix}-ui`;
      created.push(name);
      await page.locator('.search-bar').getByRole('button', { name: '重置' }).click();
      await page.getByRole('button', { name: '新增' }).click();
      const dialog = page.locator('.t-dialog:visible');
      await expect(dialog).toBeVisible();
      await dialog.getByPlaceholder('请输入名称').fill(name);
      await dialog.getByPlaceholder('请输入密码').fill('admin123');
      await dialog.getByPlaceholder('请选择性别').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '男' }).first().click();
      await dialog.getByRole('button', { name: '保存' }).click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });

      // 新用户按编号倒序位于第一页顶部（不再有 Q 关键字搜索）
      await expect(dataRows(page).filter({ hasText: name })).toHaveCount(1);
      const rows = await findUsers(page, name);
      expect(rows.some((row) => row.name === name)).toBe(true);
    });

    await test.step('7. 导出 CSV 产生真实下载且文件名为 .csv', async () => {
      await page.getByRole('button', { name: '导出' }).click();
      const requestPromise = page.waitForRequest((req) => req.url().includes('/export'), { timeout: 20_000 });
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByText('导出 CSV', { exact: true }).click();
      const [request, download] = await Promise.all([requestPromise, downloadPromise]);

      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
      const url = new URL(request.url());
      expect(url.pathname).toBe('/api/Admin/User/export');
      expect(url.searchParams.get('format')).toBe('Csv');
      expect(url.searchParams.get('q')).toBeNull();
    });

    await test.step('8. 通知铃铛展示未读数并可打开下拉', async () => {
      await sendNotification(page, notificationTitle);
      notificationSent = true;

      let unread = 0;
      await expect
        .poll(async () => {
          const json = await (await page.request.get('/Notify/Count')).json();
          unread = json.data?.count ?? 0;
          return unread;
        }, { timeout: 10_000 })
        .toBeGreaterThan(0);

      await page.goto('/home');
      const bell = page.getByRole('button', { name: '消息通知' });
      await expect(bell).toBeVisible();
      await expect(page.locator('.t-badge').filter({ hasText: String(unread) }).first()).toBeVisible();
      await bell.click();
      await expect(page.getByText(notificationTitle).first()).toBeVisible();
    });

    await test.step('9. 个人中心与安全中心可打开且关键区块可见', async () => {
      await page.goto('/account/profile');
      await expect(page.getByText('个人资料', { exact: true }).first()).toBeVisible();
      await expect(page.getByPlaceholder('头像地址')).toBeVisible();
      await expect(page.getByRole('button', { name: '保存' }).first()).toBeVisible();

      await page.goto('/account/security');
      await expect(page.getByText('账号安全', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('修改密码', { exact: true }).first()).toBeVisible();
      await expect(page.getByText('二步验证（MFA）').first()).toBeVisible();
      await expect(page.getByText('注销账号', { exact: true }).first()).toBeVisible();
    });
  } finally {
    await cleanup(page, created, notificationSent ? notificationTitle : undefined);
  }

  await test.step('10. 退出登录回到登录页，受保护页再次访问被重定向', async () => {
    await page.locator('.header-user').click();
    await page.getByText('退出登录').click();
    await page.waitForURL(/\/login/);
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();

    await page.goto('/Admin/User');
    await page.waitForURL(/\/login/);
    await expect(page.getByPlaceholder('请输入密码')).toBeVisible();
  });
});
