import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiDelete, collectPageErrors, tableRows, uniqueName } from './helpers';

/**
 * 演示实体（School/Student）不在本仓用户中心宿主内，列表能力改用内置 Admin/User 验证。
 */
const LIST_PATH = '/Admin/User';

let ctx: APIRequestContext;
const createdUserNames: string[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
});

test.afterAll(async () => {
  for (const name of createdUserNames) {
    const res = await ctx.get(`/api/Admin/User?pageIndex=0&pageSize=10&Q=${encodeURIComponent(name)}`);
    if (!res.ok()) continue;
    const json = await res.json();
    for (const row of json.data ?? []) {
      if ((row.name ?? row.Name) === name && row.id != null) await apiDelete(ctx, `/api/Admin/User/${row.id}`);
    }
  }
  await ctx.dispose();
});

test.describe('列表页增强能力', () => {
  test('列表加载、工具栏与列设置', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto(LIST_PATH);
    await expect(page.locator('.t-table')).toBeVisible();
    await expect(page.getByRole('button', { name: '新增' })).toBeVisible();
    await expect(page.getByRole('button', { name: '导出' })).toBeVisible();
    await expect(page.getByRole('button', { name: '导入' })).toBeVisible();

    await page.getByRole('button', { name: '列设置' }).click();
    await expect(page.getByText('显示列与顺序')).toBeVisible();
    await page.keyboard.press('Escape');
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('图表视图与表格视图可切换', async ({ page }) => {
    await page.goto(LIST_PATH);
    await expect(page.locator('.t-table')).toBeVisible();
    await page.getByRole('button', { name: '图表', exact: true }).click();
    await expect(page.locator('.chart-card')).toBeVisible();
    await page.getByRole('button', { name: '表格', exact: true }).click();
    await expect(page.locator('.t-table')).toBeVisible();
  });

  test('新增表单必填校验并创建数据', async ({ page }) => {
    const name = uniqueName('列表页用户');
    createdUserNames.push(name);
    await page.goto(LIST_PATH);
    await page.getByRole('button', { name: '新增' }).click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();

    // 不填任何字段直接保存，应出现必填提示且弹窗不关闭
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog.locator('.field-error').first()).toContainText('不能为空');
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder('请输入名称').fill(name);
    await dialog.getByPlaceholder('请输入密码').fill('abc12345');
    await dialog.getByPlaceholder('请选择性别').click();
    await page.locator('.t-select-option').filter({ hasText: '男' }).first().click();
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden({ timeout: 15000 });

    await page.getByPlaceholder('请输入关键字').fill(name);
    await page.getByRole('button', { name: '查询', exact: true }).click();
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);
  });

  test('详情弹窗展示字段值', async ({ page }) => {
    await page.goto(LIST_PATH);
    await tableRows(page).first().getByText('详情').click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('详情')).toBeVisible();
  });
});

