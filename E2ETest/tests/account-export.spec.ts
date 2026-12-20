import fs from 'node:fs';
import { expect, test } from '@playwright/test';

/**
 * 个人数据导出（SPA-64）：只下载当前登录用户本人，后端拒绝代下他人数据；
 * 下载必须走带鉴权的同源请求，不把令牌写进地址。
 */
test.describe('个人数据导出', () => {
  test('个人资料页下载本人数据 JSON 且不暴露密码', async ({ page }) => {
    await page.goto('/account/profile');
    await expect(page.locator('.profile-card')).toBeVisible();

    const requestPromise = page.waitForRequest(
      (request) => request.url().includes('/Admin/User/ExportData'),
      { timeout: 20000 },
    );
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.locator('[data-testid="export-personal"]').click();
    const [request, download] = await Promise.all([requestPromise, downloadPromise]);

    const url = new URL(request.url());
    expect(url.pathname).toBe('/api/Admin/User/ExportData');
    expect(url.searchParams.has('id')).toBe(false);
    expect(url.searchParams.has('userId')).toBe(false);
    expect(url.href).not.toContain('token=');
    expect(download.suggestedFilename()).toBe('personal-data.json');

    const file = await download.path();
    expect(file).toBeTruthy();
    const data = JSON.parse(fs.readFileSync(file!, 'utf-8')) as {
      个人资料?: { name?: string };
      令牌记录?: Array<{ token?: string }>;
    };
    expect(data.个人资料?.name).toBe('admin');
    expect(JSON.stringify(data)).not.toMatch(/password/i);
    for (const item of data.令牌记录 ?? []) {
      if (item.token) expect(item.token.length).toBeLessThanOrEqual(11);
    }
  });
});
