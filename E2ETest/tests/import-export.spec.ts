import { expect, test } from '@playwright/test';
import { buildZip } from './zip';
import { searchItem } from './helpers';

/**
 * 《皮肤功能清单》§6 要求：Zip 导出下载 + Zip（内含 Csv）导入落库。
 * 列表能力使用内置 Admin/User 验证，与 list.spec.ts 保持一致。
 */
const LIST_PATH = '/Admin/User';

test.describe('导入导出（Zip）', () => {
  test('导出 Zip 触发 zip 下载且导出地址为同源单斜杠', async ({ page }) => {
    await page.goto(LIST_PATH);
    await expect(page.locator('.t-table')).toBeVisible();
    // 先设置查询条件，验证导出基于当前查询而非整表；新版元数据不再下发 Q，改用 RoleId=管理员
    const roleItem = searchItem(page, '角色');
    await roleItem.locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: '管理员' }).first().click();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '查询', exact: true }).click();
    await page.waitForTimeout(600);

    // 导出收纳在「导出」下拉内，格式来自共享常量 EXPORT_FORMATS
    await page.getByRole('button', { name: '导出' }).click();
    const reqPromise = page.waitForRequest((r) => r.url().includes('/export'), { timeout: 20000 });
    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await page.getByText('导出 Zip', { exact: true }).click();
    const [req, download] = await Promise.all([reqPromise, downloadPromise]);

    expect(download.suggestedFilename().toLowerCase()).toContain('.zip');
    expect(req.url()).toContain('format=Zip');
    // 协议相对地址（//Admin/User/...）会被浏览器解析成主机名 admin，导出地址必须是同源单斜杠
    const url = new URL(req.url());
    expect(url.host).toBe(new URL(page.url()).host);
    expect(url.pathname.startsWith('//')).toBeFalsy();
    expect(url.searchParams.get('RoleId')).toBe('1');
  });

  test('导入 Zip（内含 Csv）新增用户并落库', async ({ page }) => {
    await page.goto(LIST_PATH);
    await expect(page.locator('.t-table')).toBeVisible();

    const name = `e2e-zip-${Date.now()}`;
    // 显式主键：导入走实体 Merge（按主键/唯一索引匹配），给定不冲突的高位主键确保只新增
    const id = 9_200_000 + (Date.now() % 90_000);
    const csv = `Id,Name,DisplayName,Password\n${id},${name},Zip导入,admin123\n`;
    const zip = buildZip([{ name: 'users.csv', content: csv }]);

    // 通过工具栏「导入」触发文件选择（导入前会记录页面/租户作用域，防止旧操作串页）
    const importResponsePromise = page.waitForResponse(
      (r) => r.url().includes('/import') && r.request().method() === 'POST',
      { timeout: 30000 },
    );
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '导入', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: 'users.zip',
      mimeType: 'application/zip',
      buffer: zip,
    });
    const importResponse = await importResponsePromise;
    expect(importResponse.ok()).toBeTruthy();
    const importBody = await importResponse.json();
    expect(importBody.code).toBe(0);
    expect(importBody.data?.success).toBeGreaterThanOrEqual(1);

    // C-07：Zip 自动解包导入，结果弹窗给出汇总
    const dialog = page.locator('.t-dialog:visible').filter({ hasText: '导入结果' });
    await expect(dialog).toBeVisible({ timeout: 20000 });
    await expect(dialog.getByText(/成功/).first()).toBeVisible();
    await dialog.getByRole('button', { name: '知道了' }).click();

    // 落库校验：按用户名搜索能查到导入行
    const res = await page.request.get(`/api/Admin/User?q=${encodeURIComponent(name)}`);
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(JSON.stringify(body)).toContain('Zip导入');

    // 清理导入行，避免污染后续会话
    for (const row of (body.data ?? []) as Array<Record<string, unknown>>) {
      const rowName = row.name ?? row.Name;
      const rowId = row.id ?? row.Id;
      if (rowName === name && rowId != null) await page.request.delete(`/api/Admin/User/${rowId}`);
    }
  });
});
