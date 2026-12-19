import { expect, test, type Page } from '@playwright/test';
import { uniqueName } from './helpers';

const USER_API = '/api/Admin/User';
const CUBE_CONFIG = '/api/Admin/Cube';

/** 读取当前登录用户（用于目标用户上下文的稳定编号）。 */
async function currentUser(page: Page) {
  const res = await page.request.get('/Auth/Info');
  expect(res.ok()).toBeTruthy();
  const json = await res.json();
  return json.data as { id: number; name: string; displayName?: string };
}

async function readCubeConfig(page: Page) {
  const res = await page.request.get(CUBE_CONFIG);
  const json = await res.json();
  expect(json.code).toBe(0);
  return json.data as Record<string, unknown>;
}

const nav = (page: Page) => page.getByTestId('user-nav');

test.describe('用户导航（UserNav）', () => {
  test('本人账户：资料 → 账号安全；开启多租户后可切到我的租户并刷新保持', async ({ page }) => {
    const original = await readCubeConfig(page);
    expect(original.enableTenant).toBe(false);
    try {
      // 用完整配置对象往返保存，确保只改 EnableTenant，不把其他设置置空
      const saved = await page.request.put(CUBE_CONFIG, { data: { ...original, enableTenant: true } });
      expect(saved.ok()).toBeTruthy();

      await page.goto('/account/profile');
      await expect(nav(page)).toHaveAttribute('data-user-nav-kind', 'account');
      await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(3);
      await expect(nav(page).locator('[data-user-nav-key="profile"]')).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('.profile-card').first()).toBeVisible();

      await nav(page).locator('[data-user-nav-key="security"]').click();
      await expect(page).toHaveURL(/\/account\/security$/);
      await expect(nav(page).locator('[data-user-nav-key="security"]')).toHaveAttribute('aria-current', 'page');
      await expect(page.getByText('修改密码', { exact: true }).first()).toBeVisible();

      await nav(page).locator('[data-user-nav-key="tenants"]').click();
      await expect(page).toHaveURL(/\/account\/tenants$/);
      await expect(nav(page).locator('[data-user-nav-key="tenants"]')).toHaveAttribute('aria-current', 'page');
      await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(3);

      // 刷新后目标租户页与激活态保持
      await page.reload();
      await expect(nav(page).locator('[data-user-nav-key="tenants"]')).toHaveAttribute('aria-current', 'page');
      await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(3);
    } finally {
      const restored = await page.request.put(CUBE_CONFIG, { data: original });
      expect(restored.ok()).toBeTruthy();
    }

    // 关闭多租户后：普通账户页只显示两项；已在租户页时仍保留租户项
    await page.goto('/account/profile');
    await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(2);
    await expect(nav(page).locator('[data-user-nav-key="tenants"]')).toHaveCount(0);
    await page.goto('/account/tenants');
    await expect(nav(page).locator('[data-user-nav-key="tenants"]')).toBeVisible();
    await expect(nav(page).locator('[data-user-nav-key="tenants"]')).toHaveAttribute('aria-current', 'page');
  });

  test('管理员用户上下文：详情 → 关联账号 → 令牌 → OAuth → 日志 → 通知，目标保持且刷新可用', async ({ page }) => {
    const me = await currentUser(page);
    await page.goto(`/Admin/User/Detail?Id=${me.id}`);

    await expect(nav(page)).toHaveAttribute('data-user-nav-kind', 'user');
    await expect(nav(page)).toHaveAttribute('data-target-id', String(me.id));
    await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(6);
    await expect(nav(page).locator('[data-user-nav-key="basic"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav(page).getByTestId('user-nav-target-name')).toContainText(me.displayName || me.name);
    await expect(page.getByTestId('user-detail-hero')).toBeVisible();
    await expect(page.getByTestId('user-detail-basic')).toBeVisible();

    // Edit 入口仍激活“资料详情”，不要落到无 /meta 的降级页
    await page.goto(`/Admin/User/Edit?Id=${me.id}`);
    await expect(nav(page).locator('[data-user-nav-key="basic"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByTestId('user-detail-hero')).toBeVisible();

    const steps = [
      { key: 'binds', path: '/Admin/UserConnect', title: '用户链接', api: '/api/Admin/UserConnect' },
      { key: 'tokens', path: '/Admin/UserToken', title: '用户令牌', api: '/api/Admin/UserToken' },
      { key: 'oauth', path: '/Admin/OAuthLog', title: 'OAuth日志', api: '/api/Admin/OAuthLog' },
      { key: 'logs', path: '/Admin/Log', title: '审计日志', api: '/api/Admin/Log' },
      { key: 'notices', path: '/Admin/NotificationRecord', title: '通知记录', api: '/api/Admin/NotificationRecord' },
    ];

    for (const step of steps) {
      const listResponse = page.waitForResponse(
        (response) =>
          response.request().method() === 'GET' &&
          response.url().includes(`${step.api}?`) &&
          /[?&]userid=/i.test(response.url()),
      );
      await nav(page).locator(`[data-user-nav-key="${step.key}"]`).click();
      await page.waitForURL((url) => url.pathname === step.path && url.searchParams.get('userId') === String(me.id));
      await expect(nav(page).locator(`[data-user-nav-key="${step.key}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(nav(page)).toHaveAttribute('data-target-id', String(me.id));
      await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(6);
      await expect(page.locator('.page-title, .list-page-title').filter({ hasText: step.title }).first()).toBeVisible();

      const response = await listResponse;
      expect(response.status()).toBe(200);
      const body = decodeURIComponent(response.url());
      expect(body).toMatch(new RegExp(`[?&]UserId=${me.id}(?:&|$)`, 'i'));
      if (step.key === 'notices') expect(body).toMatch(/[?&]Channel=InApp(?:&|$)/i);
    }

    // 通知记录页：channel=InApp 在浏览器地址与刷新后均保持
    await expect(page).toHaveURL(/channel=InApp/);
    await page.reload();
    await expect(nav(page).locator('[data-user-nav-key="notices"]')).toHaveAttribute('aria-current', 'page');
    await expect(nav(page)).toHaveAttribute('data-target-id', String(me.id));
    await expect(page.locator('.page-title, .list-page-title').filter({ hasText: '通知记录' }).first()).toBeVisible();
  });

  test('非管理员带 ?userId= 不生成他人导航，也不应用他人过滤', async ({ page, browser }) => {
    const me = await currentUser(page);
    const name = uniqueName('e2e-nav');
    const password = 'E2ePass123!';
    const created = await page.request.post(USER_API, {
      data: { Name: name, Password: password, DisplayName: '导航测试用户', Sex: 1, Enable: true, RoleId: 3 },
    });
    const createdJson = await created.json();
    expect(createdJson.code).toBe(0);
    const userId = createdJson.data?.id ?? createdJson.data?.Id;
    expect(userId).toBeTruthy();

    let context: Awaited<ReturnType<typeof browser.newContext>> | null = null;
    try {
      context = await browser.newContext({
        baseURL: test.info().project.use.baseURL,
        // Playwright Test 的 browser 会沿用项目的 storageState；显式清空才是未登录的新会话
        storageState: { cookies: [], origins: [] },
        viewport: { width: 1440, height: 900 },
        locale: 'zh-CN',
      });
      const other = await context.newPage();
      await other.goto('/login');
      await other.getByPlaceholder('请输入用户名').fill(name);
      await other.getByPlaceholder('请输入密码').fill(password);
      await other.getByRole('button', { name: '登录', exact: true }).click();
      await other.waitForURL('**/home');

      const apiUrls: string[] = [];
      other.on('request', (request) => {
        if (request.url().includes('/api/')) apiUrls.push(decodeURIComponent(request.url()));
      });

      await other.goto(`/Admin/UserConnect?userId=${me.id}`);
      await expect(other.getByTestId('user-nav')).toHaveCount(0);
      await other.waitForTimeout(800);
      expect(apiUrls.some((url) => /[?&]UserId=/i.test(url))).toBe(false);

      await other.goto(`/Admin/User/Detail?Id=${me.id}`);
      await expect(other.getByTestId('user-nav')).toHaveCount(0);
      await expect(other.getByTestId('user-detail-error')).toBeVisible();

      // 本人过滤（userId=自己）仍允许应用，但管理员上下文导航只在能看他人时出现
      await other.goto(`/Admin/UserConnect?userId=${userId}`);
      await expect(other.getByTestId('user-nav')).toHaveCount(1);
      await expect(other.getByTestId('user-nav')).toHaveAttribute('data-target-id', String(userId));
      await expect(other.getByTestId('user-nav')).toHaveAttribute('data-user-nav-kind', 'user');
    } finally {
      await context?.close();
      await page.request.delete(`${USER_API}/${userId}`);
    }
  });

  test('手机宽度：导航可横向滚动、页面级无溢出，Tab 聚焦后 Enter 可切换', async ({ page }) => {
    const me = await currentUser(page);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(`/Admin/User/Detail?Id=${me.id}`);
    await expect(nav(page)).toHaveAttribute('data-user-nav-kind', 'user');

    const scroll = nav(page).locator('.user-nav-scroll');
    await expect(scroll).toBeVisible();
    const metrics = await scroll.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(metrics.scrollWidth).toBeGreaterThan(metrics.clientWidth);
    const scrollLeft = await scroll.evaluate((el) => {
      el.scrollLeft = el.scrollWidth;
      return el.scrollLeft;
    });
    expect(scrollLeft).toBeGreaterThan(0);
    await expect(nav(page).locator('.user-nav-scrollwrap.has-fade')).toHaveCount(0);
    await scroll.evaluate((el) => {
      el.scrollLeft = 0;
    });
    await expect(nav(page).locator('.user-nav-scrollwrap.has-fade')).toHaveCount(1);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    // 键盘：Tab 走到导航项，焦点可见，Enter 切换
    let focusedKey: string | null = null;
    for (let i = 0; i < 160 && !focusedKey; i++) {
      await page.keyboard.press('Tab');
      focusedKey = await page.evaluate(() => document.activeElement?.getAttribute('data-user-nav-key') ?? null);
    }
    expect(focusedKey).toBeTruthy();
    expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible') ?? false)).toBe(true);
    if (focusedKey === 'basic') {
      await page.keyboard.press('Tab');
      focusedKey = await page.evaluate(() => document.activeElement?.getAttribute('data-user-nav-key') ?? null);
    }
    expect(focusedKey).not.toBe('basic');
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.searchParams.get('userId') === String(me.id));
    await expect(nav(page).locator(`[data-user-nav-key="${focusedKey}"]`)).toHaveAttribute('aria-current', 'page');
  });

  test('无关页面不显示；目标不存在时回落“用户 #id”', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
    await page.goto('/notify');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);
    await page.goto('/Admin/User');
    await expect(page.getByTestId('user-nav')).toHaveCount(0);

    await page.goto('/Admin/User/Detail?Id=99999999');
    await expect(nav(page)).toHaveAttribute('data-user-nav-kind', 'user');
    await expect(nav(page).locator('[data-user-nav-key]')).toHaveCount(6);
    await expect(nav(page).getByTestId('user-nav-target-name')).toHaveText('用户 #99999999');
    await expect(page.getByTestId('user-detail-error')).toBeVisible();
  });
});
