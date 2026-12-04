/**
 * 工作台与通知（《皮肤功能清单》§6.3 E-01/E-02/F-01/F-02）
 */
import { expect, test } from '@playwright/test';
import { uniqueName } from './helpers';

test.describe('工作台', () => {
  test('卡片与 KPI 渲染真实数据', async ({ page }) => {
    await page.goto('/home');
    await page.request.post('/api/Admin/Index/ResetWidgetLayout');
    await page.reload();
    await expect(page.getByText('用户总数')).toBeVisible();
    const widgets = page.locator('[data-widget]');
    expect(await widgets.count()).toBeGreaterThan(1);
    await expect(page.locator('[data-widget="Profile"]')).toContainText('管理员');
  });

  test('布局隐藏、保存、刷新保持与恢复', async ({ page }) => {
    await page.goto('/home');
    await page.request.post('/api/Admin/Index/ResetWidgetLayout');
    await page.reload();
    const target = page.locator('[data-widget="Profile"]');
    await expect(target).toBeVisible();

    await page.getByRole('button', { name: '编辑布局' }).click();
    await target.getByRole('button', { name: '隐藏' }).click();
    await expect(page.getByText('已隐藏的卡片')).toBeVisible();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();

    await page.reload();
    await expect(page.getByText('用户总数')).toBeVisible();
    await expect(page.locator('[data-widget="Profile"]')).toHaveCount(0);

    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByText(/点击恢复/).click();
    await page.getByRole('button', { name: '保存' }).click();
    await expect(page.getByText('布局已保存')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-widget="Profile"]')).toBeVisible();

    await page.getByRole('button', { name: '编辑布局' }).click();
    await page.getByRole('button', { name: '重置' }).click();
    await expect(page.getByText('布局已重置')).toBeVisible();
    await page.request.post('/api/Admin/Index/ResetWidgetLayout');
  });
});

test.describe('通知', () => {
  test('铃铛未读数、消息中心列表与已读', async ({ page }) => {
    const title = uniqueName('e2e6-notify');
    const send = await page.request.post('/api/Admin/NotificationSend/Send', {
      data: {
        ToAdmins: true,
        Title: title,
        Content: 'E2E 通知内容',
        Category: 'System',
        Level: 'Info',
        Channels: ['InApp'],
      },
    });
    expect((await send.json()).code).toBe(0);

    try {
      let countBefore = 0;
      await expect
        .poll(async () => {
          const json = await (await page.request.get('/Notify/Count')).json();
          countBefore = json.data?.count ?? 0;
          return countBefore;
        }, { timeout: 10_000 })
        .toBeGreaterThan(0);

      await page.goto('/home');
      const bell = page.getByRole('button', { name: '消息通知' });
      await expect(bell).toBeVisible();
      await expect(page.locator('.t-badge').filter({ hasText: String(countBefore) }).first()).toBeVisible();

      await bell.click();
      await expect(page.getByText(title)).toBeVisible();
      await page.getByText('查看全部').click();
      await expect(page).toHaveURL(/\/notify/);
      const row = page.locator('.t-table tbody tr').filter({ hasText: title });
      await expect(row).toHaveCount(1);
      await row.getByText('已读', { exact: true }).click();
      await expect(page.locator('.t-message').filter({ hasText: '已标记为已读' })).toBeVisible();
      await expect(row).toContainText('已读');
      await expect
        .poll(async () => {
          const json = await (await page.request.get('/Notify/Count')).json();
          return json.data?.count ?? 0;
        }, { timeout: 10_000 })
        .toBeLessThan(countBefore);
    } finally {
      const found = await (await page.request.get('/api/Admin/NotificationRecord', { params: { pageIndex: 0, pageSize: 50, q: title } })).json();
      // 记录删除走站内信接口：NotificationRecord 是只读实体，DELETE /api/... 会 404
      for (const row of found.data ?? []) await page.request.post('/Notify/Delete', { data: { Id: row.id } });
    }
  });
});
