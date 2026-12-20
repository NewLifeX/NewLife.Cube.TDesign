/**
 * 列表 ItemType 覆盖（《皮肤功能清单》§6.3）
 */
import { expect, test, type Page } from '@playwright/test';
import { dataRows, pageDelete, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function search(page: Page, keyword: string, path = '/Admin/User') {
  // 新版元数据不再下发 Q 关键字；新建记录按编号倒序位于列表第一页
  void keyword;
  await page.goto(path);
  await expect(page.locator('.t-table')).toBeVisible();
}

test.describe('列表 ItemType', () => {
  test('文本/布尔/枚举/关联/日期时间按类型渲染', async ({ page }) => {
    const name = uniqueName('e2e6-types');
    const created = await page.request.post(USER, {
      data: { Name: name, Password: 'admin123', DisplayName: `${name}-显示`, Sex: 2, Enable: true, RoleId: 3 },
    });
    const user = (await created.json()).data;
    try {
      await search(page, name);
      const row = dataRows(page).filter({ hasText: `${name}-显示` });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('女');
      await expect(row).toContainText('普通用户');
      await expect(row.locator('.cell-bool').first()).toBeVisible();

      // 最小日期 0001-01-01 由皮肤主动隐藏；日期格式化用有登录记录的 admin 校验
      await search(page, 'admin');
      await expect(dataRows(page).filter({ hasText: '管理员' }).first()).toContainText(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);
    } finally {
      await pageDelete(page, `${USER}/${user.id}`);
    }
  });

  test('数值右对齐、千分位与容量单位', async ({ page }) => {
    const name = uniqueName('e2e6-num');
    const created = await page.request.post('/api/Cube/Attachment', {
      data: { FileName: `${name}.bin`, Title: name, Size: 1234567, Downloads: 1234 },
    });
    const file = (await created.json()).data;
    try {
      await search(page, name, '/Cube/Attachment');
      const row = dataRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('1,234');

      const downloads = row.getByText('1,234', { exact: true });
      expect(await downloads.evaluate((el) => getComputedStyle(el.closest('td')!).textAlign)).toBe('right');
      // 容量按 GMK 显示为 1.2M / 1.18MB 之类
      await expect(row).toContainText(/\d+(\.\d+)?\s?M/);
    } finally {
      await pageDelete(page, `/api/Cube/Attachment/${file.id}`);
    }
  });

  test('时长字段格式化', async ({ page }) => {
    const name = uniqueName('e2e6-span');
    const created = await page.request.post('/api/Admin/AccessRule', {
      data: { Name: name, Priority: 0, ActionKind: 1, BlockCode: 0, LimitDimension: 1, LimitCycle: 3661, LimitTimes: 5 },
    });
    const rule = (await created.json()).data;
    try {
      await search(page, name, '/Admin/AccessRule');
      const row = dataRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('01:01:01');
    } finally {
      await pageDelete(page, `/api/Admin/AccessRule/${rule.id}`);
    }
  });

  test('图片列渲染缩略图', async ({ page }) => {
    await search(page, 'admin');
    const row = dataRows(page).filter({ hasText: '管理员' }).first();
    await expect(row).toHaveCount(1);
    const img = row.locator('img').first();
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('src', /Avatar/);
  });

  test('Markdown 富文本列渲染内容', async ({ page }) => {
    const name = uniqueName('e2e6-md');
    const created = await page.request.post('/api/Admin/Role', {
      data: { Name: name, Type: 1, DataScope: 0, Sort: 9, Ex1: 0, Ex2: 0, Ex3: 0, Remark: '**加粗内容**' },
    });
    const role = (await created.json()).data;
    try {
      await search(page, name, '/Admin/Role');
      const row = dataRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('加粗内容');
    } finally {
      await pageDelete(page, `/api/Admin/Role/${role.id}`);
    }
  });

  test('虚拟列生成可点击地址', async ({ page }) => {
    const name = uniqueName('e2e6-link');
    const created = await page.request.post('/api/Cube/CronJob', {
      data: { Name: name, Cron: '0 0 3 * * ?', Enable: false },
    });
    const job = (await created.json()).data;
    try {
      await search(page, name, '/Cube/CronJob');
      const row = dataRows(page).filter({ hasText: name });
      await expect(row).toHaveCount(1);
      const execute = row.getByRole('link', { name: '马上执行' });
      await expect(execute).toBeVisible();
      await expect(execute).toHaveAttribute('href', new RegExp(`/Cube/CronJob/ExecuteNow\\?id=${job.id}`));
    } finally {
      await pageDelete(page, `/api/Cube/CronJob/${job.id}`);
    }
  });

  test('列宽与横向滚动', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();
    const headers = page.locator('.t-table thead th');
    const widthOf = async (label: string) =>
      Number.parseFloat(await headers.filter({ hasText: label }).first().evaluate((el) => getComputedStyle(el).width));
    expect(await widthOf('编号')).toBe(80);
    // 新版元数据为登录次数声明 80~100、为最后登录声明 150~170：按内容在区间内自适应
    const loginsWidth = await widthOf('登录次数');
    expect(loginsWidth).toBeGreaterThanOrEqual(80);
    expect(loginsWidth).toBeLessThanOrEqual(100);
    const lastLoginWidth = await widthOf('最后登录');
    expect(lastLoginWidth).toBeGreaterThanOrEqual(150);
    expect(lastLoginWidth).toBeLessThanOrEqual(170);

    await page.setViewportSize({ width: 720, height: 900 });
    const scroller = page.locator('.t-table__content');
    const overflow = await scroller.evaluate((el) => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }));
    expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
    expect(await page.locator('.cube-table-scroll').evaluate((el) => getComputedStyle(el).overflowX)).toBe('auto');
  });
});
