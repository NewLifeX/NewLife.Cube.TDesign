/**
 * 导出多格式 + 导入（《皮肤功能清单》§6.3）
 */
import { expect, test } from '@playwright/test';
import { pageDelete, searchItem, uniqueName } from './helpers';

const USER = '/api/Admin/User';

const formats = [
  { label: '导出 Excel', key: 'Excel', ext: /\.xlsx$/i },
  { label: '导出 CSV', key: 'Csv', ext: /\.csv$/i },
  { label: '导出 JSON', key: 'Json', ext: /\.json$/i },
  { label: '导出 XML', key: 'Xml', ext: /\.xml$/i },
  { label: '导出 Zip', key: 'Zip', ext: /\.zip$/i },
];

test.describe('导出与导入', () => {
  for (const item of formats) {
    test(`${item.label} 真实下载并透传查询条件`, async ({ page }) => {
      await page.goto('/Admin/User');
      await expect(page.locator('.t-table')).toBeVisible();
      // 新版元数据不再下发 Q；按 RoleId=管理员筛选到唯一 admin（演示库仅一个管理员）
      const roleItem = searchItem(page, '角色');
      await roleItem.locator('.t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '管理员' }).first().click();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '查询', exact: true }).click();
      await expect(page.getByText(/共 1 条/).first()).toBeVisible();

      await page.getByRole('button', { name: '导出' }).click();
      const reqPromise = page.waitForRequest((req) => req.url().includes('/export'), { timeout: 20_000 });
      const downloadPromise = page.waitForEvent('download', { timeout: 20_000 });
      await page.getByText(item.label, { exact: true }).click();
      const [request, download] = await Promise.all([reqPromise, downloadPromise]);

      expect(download.suggestedFilename()).toMatch(item.ext);
      const url = new URL(request.url());
      expect(url.pathname).toBe('/api/Admin/User/export');
      expect(url.searchParams.get('format')).toBe(item.key);
      expect(url.searchParams.get('RoleId')).toBe('1');
      expect(url.host).toBe(new URL(page.url()).host);
    });
  }

  test('导入 Csv 真实落库', async ({ page }) => {
    const name = uniqueName('e2e6-csv');
    const id = 9_700_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password,Sex\n${id},${name},Csv导入,admin123,1\n`;
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();

    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'users.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });

    const dialog = page.locator('.t-dialog:visible').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog).toContainText('成功');
    await dialog.getByRole('button', { name: '知道了' }).click();
    await expect(dialog).toHaveCount(0);

    try {
      const rows = await page.request.get(USER, { params: { pageIndex: 0, pageSize: 20, q: name } });
      const body = await rows.json();
      expect(body.page?.totalCount ?? 0).toBe(1);
      expect(body.data?.[0]?.displayName).toBe('Csv导入');
    } finally {
      const found = await (await page.request.get(USER, { params: { pageIndex: 0, pageSize: 50, q: name } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `${USER}/${row.id}`);
    }
  });

  test('非法 Excel 文件给出明确错误且不落库', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'broken.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from('not a workbook', 'utf-8'),
    });

    const dialog = page.locator('.t-dialog:visible').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog.locator('.t-alert--error')).toBeVisible();
    await dialog.getByRole('button', { name: '知道了' }).click();
  });
});
