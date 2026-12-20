/**
 * 批量操作与开发操作（《皮肤功能清单》§6.3 C-08/C-09/C-10）
 */
import { expect, test, type Page } from '@playwright/test';
import { dataRows, pageDelete, searchItem, uniqueName } from './helpers';

const USER = '/api/Admin/User';
const PARAM = '/api/Admin/Parameter';

async function searchUsers(page: Page, keyword: string) {
  // 新版元数据不再下发 Q/keyword（/api/Admin/User/meta 的 search 只有 RoleId 等字段）；
  // 列表按编号倒序，刚创建的用户位于第一页顶部，直接按前缀文本定位。
  void keyword;
  await page.goto('/Admin/User');
  await expect(page.locator('.t-table')).toBeVisible();
  await page.waitForTimeout(300);
}

async function expectEnable(page: Page, ids: Array<unknown>, enable: boolean) {
  await expect
    .poll(async () => {
      for (const id of ids) {
        const res = await page.request.get(`${USER}/${id}`);
        const json = await res.json();
        if (json.data?.enable !== enable) return false;
      }
      return true;
    }, { timeout: 10_000 })
    .toBe(true);
}

test.describe('批量与开发操作', () => {
  test('批量启用与批量停用', async ({ page }) => {
    const prefix = uniqueName('e2e6-batch');
    const first = (
      await (
        await page.request.post(USER, { data: { Name: `${prefix}-a`, Password: 'admin123', Sex: 1, Enable: false, RoleId: 3 } })
      ).json()
    ).data;
    const second = (
      await (
        await page.request.post(USER, { data: { Name: `${prefix}-b`, Password: 'admin123', Sex: 1, Enable: false, RoleId: 3 } })
      ).json()
    ).data;
    try {
      await searchUsers(page, prefix);
      const rows = dataRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).locator('.t-checkbox').click();
      await rows.nth(1).locator('.t-checkbox').click();
      await expect(page.locator('.batch-bar')).toContainText('已选 2 项');

      await page.locator('.batch-bar').getByRole('button', { name: '批量启用' }).click();
      const enableDialog = page.locator('.t-dialog:visible').filter({ hasText: '批量启用' });
      await expect(enableDialog).toBeVisible();
      await enableDialog.getByRole('button', { name: '确定' }).click();
      await expect(page.locator('.t-message').filter({ hasText: /批量启用成功.*2/ })).toBeVisible();
      await expectEnable(page, [first.id, second.id], true);

      const rows2 = dataRows(page).filter({ hasText: prefix });
      await rows2.nth(0).locator('.t-checkbox').click();
      await rows2.nth(1).locator('.t-checkbox').click();
      await page.locator('.batch-bar').getByRole('button', { name: '批量停用' }).click();
      const disableDialog = page.locator('.t-dialog:visible').filter({ hasText: '批量停用' });
      await disableDialog.getByRole('button', { name: '确定' }).click();
      await expect(page.locator('.t-message').filter({ hasText: /批量(禁用|停用)成功.*2/ })).toBeVisible();
      await expectEnable(page, [first.id, second.id], false);
    } finally {
      await pageDelete(page, `${USER}/${first.id}`);
      await pageDelete(page, `${USER}/${second.id}`);
    }
  });

  test('批量删除选中记录', async ({ page }) => {
    const prefix = uniqueName('e2e6-bdel');
    const first = (
      await (await page.request.post(PARAM, { data: { Name: `${prefix}-a`, Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0 } })).json()
    ).data;
    const second = (
      await (await page.request.post(PARAM, { data: { Name: `${prefix}-b`, Kind: 0, Ex1: 0, Ex2: 0, Ex3: 0 } })).json()
    ).data;
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.locator('.t-table')).toBeVisible();
      // 新建记录按编号倒序位于第一页顶部，无需旧的关键字筛选
      const rows = dataRows(page).filter({ hasText: prefix });
      await expect(rows).toHaveCount(2);
      await rows.nth(0).locator('.t-checkbox').click();
      await rows.nth(1).locator('.t-checkbox').click();

      await page.locator('.batch-bar').getByRole('button', { name: '批量删除' }).click();
      const dialog = page.locator('.t-dialog:visible').filter({ hasText: '批量删除' });
      await dialog.getByPlaceholder('请输入「删除」确认').fill('删除');
      await dialog.getByRole('button', { name: '确定' }).click();
      await expect(page.locator('.t-message').filter({ hasText: '批量删除成功' })).toBeVisible();
      await expect(dataRows(page).filter({ hasText: prefix })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${PARAM}/${first.id}`);
      await pageDelete(page, `${PARAM}/${second.id}`);
    }
  });

  test('按查询条件删除全部', async ({ page }) => {
    const prefix = uniqueName('e2e6-dall');
    // 使用“游客”角色（演示库当前无该角色用户）作为新元数据下发的 RoleId 筛选条件
    await page.request.post(USER, { data: { Name: `${prefix}-a`, Password: 'admin123', Sex: 1, Enable: true, RoleId: 4 } });
    await page.request.post(USER, { data: { Name: `${prefix}-b`, Password: 'admin123', Sex: 1, Enable: true, RoleId: 4 } });
    try {
      await searchUsers(page, prefix);
      const roleItem = searchItem(page, '角色');
      await roleItem.locator('.t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '游客' }).first().click();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: '查询', exact: true }).click();
      await expect(dataRows(page).filter({ hasText: prefix })).toHaveCount(2);

      await page.getByRole('button', { name: '删除全部' }).click();
      const dialog = page.locator('.t-dialog:visible').filter({ hasText: '按条件删除全部' });
      await expect(dialog).toContainText('当前查询条件');
      await dialog.getByPlaceholder('请输入「删除全部」确认').fill('删除全部');
      await dialog.getByRole('button', { name: '确定' }).click();
      await expect(page.locator('.t-message').filter({ hasText: '已按条件删除' })).toBeVisible();
      await expect(dataRows(page).filter({ hasText: prefix })).toHaveCount(0);
    } finally {
      const found = await (await page.request.get(USER, { params: { pageIndex: 0, pageSize: 50, q: prefix } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `${USER}/${row.id}`);
    }
  });

  test('备份/还原/清空表入口可见且二次确认', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();

    await page.getByRole('button', { name: '高级' }).click();
    for (const item of ['备份数据', '备份并导出', '还原备份', '清空数据表']) {
      await expect(page.getByText(item, { exact: true })).toBeVisible();
    }

    await page.getByText('还原备份', { exact: true }).click();
    const restore = page.locator('.t-dialog:visible').filter({ hasText: '还原备份' });
    await expect(restore).toContainText('覆盖');
    await restore.getByRole('button', { name: '取消' }).click();

    await page.getByRole('button', { name: '高级' }).click();
    await page.getByText('清空数据表', { exact: true }).click();
    const clear = page.locator('.t-dialog:visible').filter({ hasText: '清空数据表' });
    await expect(clear).toContainText('不可恢复');
    const confirm = clear.getByRole('button', { name: '确定' });
    await expect(confirm).toBeDisabled();
    await clear.getByPlaceholder('请输入「清空」确认').fill('清空');
    await expect(confirm).toBeEnabled();
    await clear.getByRole('button', { name: '取消' }).click();
  });
});
