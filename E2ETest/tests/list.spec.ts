import { expect, test, type APIRequestContext } from '@playwright/test';
import { apiCreate, apiDelete, collectPageErrors, tableRows, uniqueName } from './helpers';

let ctx: APIRequestContext;
const createdStudentIds: Array<number | string> = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  for (let i = 0; i < 2; i++) {
    const row = await apiCreate(ctx, '/api/School/Student', {
      Name: uniqueName(`列表页学生${i}`),
      ClassId: 0,
      Sex: 1,
      Age: 18 + i,
      Enable: true,
    });
    if (row?.id != null) createdStudentIds.push(row.id);
  }
});

test.afterAll(async () => {
  for (const id of createdStudentIds) await apiDelete(ctx, `/api/School/Student/${id}`);
  await ctx.dispose();
});

test.describe('列表页增强能力', () => {
  test('列表加载、工具栏与列设置', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/School/Student');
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
    await page.goto('/School/Student');
    await expect(page.locator('.t-table')).toBeVisible();
    await page.getByRole('button', { name: '图表', exact: true }).click();
    await expect(page.locator('.chart-card')).toBeVisible();
    await page.getByRole('button', { name: '表格', exact: true }).click();
    await expect(page.locator('.t-table')).toBeVisible();
  });

  test('新增表单必填校验并创建数据', async ({ page }) => {
    const name = uniqueName('列表页学生');
    await page.goto('/School/Student');
    await page.getByRole('button', { name: '新增' }).click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();

    // 不填任何字段直接保存，应出现必填提示且弹窗不关闭
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog.locator('.field-error').first()).toContainText('不能为空');
    await expect(dialog).toBeVisible();

    await dialog.getByPlaceholder('请输入名称').fill(name);
    await dialog.getByPlaceholder('请输入年龄').fill('18');
    await dialog.getByPlaceholder('请输入体重').fill('60');
    await dialog.getByPlaceholder('请输入存款').fill('100');
    await dialog.getByPlaceholder('请选择性别').click();
    await page.locator('.t-select-option').filter({ hasText: '男' }).first().click();
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(dialog).toBeHidden({ timeout: 15000 });

    await page.getByPlaceholder('请输入关键字').fill(name);
    await page.getByRole('button', { name: '搜索', exact: true }).click();
    await expect(tableRows(page).filter({ hasText: name })).toHaveCount(1);
  });

  test('详情弹窗展示字段值', async ({ page }) => {
    await page.goto('/School/Student');
    await tableRows(page).first().getByText('详情').click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('详情')).toBeVisible();
  });
});

