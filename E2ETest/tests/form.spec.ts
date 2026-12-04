/**
 * 表单 ItemType 与校验（《皮肤功能清单》§6.3 D-02/D-03/D-04）
 */
import { expect, test, type Page } from '@playwright/test';
import { dataRows, dialogInput, dialogItem, pageDelete, uniqueName } from './helpers';

const PARAM = '/api/Admin/Parameter';
const USER = '/api/Admin/User';

async function openAdd(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator('.t-table')).toBeVisible();
  await page.getByRole('button', { name: '新增' }).first().click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '新增' });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function search(page: Page, path: string, keyword: string) {
  await page.goto(path);
  await expect(page.locator('.t-table')).toBeVisible();
  await page.getByPlaceholder('请输入关键字').fill(keyword);
  await page.getByRole('button', { name: '查询', exact: true }).click();
}

test.describe('表单 ItemType 与校验', () => {
  test('用户新增表单渲染全部字段控件', async ({ page }) => {
    const dialog = await openAdd(page, '/Admin/User');
    await expect(dialogItem(page, dialog, '名称').locator('input[placeholder="请输入名称"]')).toBeVisible();
    await expect(dialogItem(page, dialog, '密码').locator('input[type="password"]')).toBeVisible();
    await expect(dialogItem(page, dialog, '性别').locator('.t-select')).toBeVisible();
    await expect(dialogItem(page, dialog, '角色').locator('.t-select')).toBeVisible();
    await expect(dialogItem(page, dialog, '角色组').locator('.t-select')).toBeVisible();
    await expect(dialogItem(page, dialog, '启用').locator('.t-switch')).toBeVisible();
    await expect(dialogItem(page, dialog, '年龄').locator('.t-input-number')).toBeVisible();
    await expect(dialogItem(page, dialog, '生日').locator('.t-date-picker')).toBeVisible();
    await expect(dialogItem(page, dialog, '头像').locator('input[placeholder="图片地址"]')).toBeVisible();
    await expect(dialogItem(page, dialog, '备注').locator('textarea')).toBeVisible();
    // area4：四级地区级联
    await expect(dialogItem(page, dialog, '地区').locator('.field-area .t-select')).toHaveCount(4);

    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('必填校验逐字段提示并阻止提交', async ({ page }) => {
    const dialog = await openAdd(page, '/Admin/Parameter');
    await dialog.getByRole('button', { name: '保存' }).click();
    for (const label of ['名称', '种类', '扩展1', '扩展2', '扩展3']) {
      await expect(dialogItem(page, dialog, label).locator('.field-error')).toContainText('不能为空');
    }
    await expect(dialog).toBeVisible();

    // 参数表单其它 ItemType：大文本 / 枚举下拉 / 数值
    await expect(dialogItem(page, dialog, '长数值').locator('textarea')).toBeVisible();
    await expect(dialogItem(page, dialog, '种类').locator('.t-select')).toBeVisible();
    await expect(dialogItem(page, dialog, '扩展1').locator('.t-input-number')).toBeVisible();
    await dialog.getByRole('button', { name: '取消' }).click();
  });

  test('时长控件提交后按秒落库', async ({ page }) => {
    const name = uniqueName('e2e6-span');
    const dialog = await openAdd(page, '/Admin/AccessRule');
    const span = dialogItem(page, dialog, '限流时间').locator('.field-timespan .t-input-number');
    await expect(span).toHaveCount(3);

    await dialogInput(page, dialog, '名称').fill(name);
    await dialogInput(page, dialog, '优先级').fill('0');
    await dialogInput(page, dialog, '优先级').press('Enter');
    await dialogInput(page, dialog, '拦截代码').fill('0');
    await dialogInput(page, dialog, '拦截代码').press('Enter');
    await dialogInput(page, dialog, '限流次数').fill('5');
    await dialogInput(page, dialog, '限流次数').press('Enter');

    await dialogItem(page, dialog, '动作').locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: '放行' }).first().click();
    await dialogItem(page, dialog, '限流维度').locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: 'IP' }).first().click();

    const parts = span.locator('input');
    await parts.nth(0).fill('1');
    await parts.nth(0).press('Enter');
    await parts.nth(1).fill('2');
    await parts.nth(1).press('Enter');
    await parts.nth(2).fill('3');
    await parts.nth(2).press('Enter');
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.locator('.t-message').filter({ hasText: '新增成功' })).toBeVisible();

    try {
      const found = await (await page.request.get('/api/Admin/AccessRule', { params: { pageIndex: 0, pageSize: 20, q: name } })).json();
      expect(found.page.totalCount).toBe(1);
      expect(found.data[0].limitCycle).toBe(3723);
    } finally {
      const found = await (await page.request.get('/api/Admin/AccessRule', { params: { pageIndex: 0, pageSize: 50, q: name } })).json();
      for (const row of found.data ?? []) await pageDelete(page, `/api/Admin/AccessRule/${row.id}`);
    }
  });

  test('服务端校验失败在表单内提示', async ({ page }) => {
    const dialog = await openAdd(page, '/Admin/User');
    await dialogInput(page, dialog, '名称').fill('admin');
    await dialogInput(page, dialog, '密码').fill('admin123');
    await dialogItem(page, dialog, '性别').locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: '男' }).first().click();
    await dialog.getByRole('button', { name: '保存' }).click();

    const alert = dialog.locator('.t-alert--error');
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toContainText(/添加失败|UNIQUE/);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: '取消' }).click();
  });

  test('新增、编辑、详情与删除完整流程', async ({ page }) => {
    const name = uniqueName('e2e6-crud');
    const updated = `${name}-改`;
    let dialog = await openAdd(page, '/Admin/Parameter');
    await dialogInput(page, dialog, '名称').fill(name);
    await dialogItem(page, dialog, '种类').locator('.t-select').click();
    await page.locator('.t-select-option:visible').filter({ hasText: '普通' }).first().click();
    for (const label of ['扩展1', '扩展2', '扩展3']) {
      const input = dialogInput(page, dialog, label);
      await input.fill('0');
      await input.press('Enter');
    }
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.locator('.t-message').filter({ hasText: '新增成功' })).toBeVisible();

    await search(page, '/Admin/Parameter', name);
    let row = dataRows(page).filter({ hasText: name });
    await expect(row).toHaveCount(1);

    await row.getByText('编辑', { exact: true }).click();
    dialog = page.locator('.t-dialog:visible').filter({ hasText: '编辑' });
    await dialogInput(page, dialog, '名称').fill(updated);
    await dialog.getByRole('button', { name: '保存' }).click();
    await expect(page.locator('.t-message').filter({ hasText: '编辑成功' })).toBeVisible();

    await search(page, '/Admin/Parameter', updated);
    row = dataRows(page).filter({ hasText: updated });
    await expect(row).toHaveCount(1);

    await row.getByText('详情', { exact: true }).click();
    const detail = page.locator('.t-dialog:visible').filter({ hasText: '详情' });
    await expect(detail).toContainText(updated);
    await detail.locator('.t-dialog__close').click();
    await expect(detail).toHaveCount(0);

    await row.getByText('删除', { exact: true }).click();
    const confirm = page.locator('.t-dialog:visible').filter({ hasText: '删除确认' });
    await confirm.getByRole('button', { name: '确定' }).click();
    await expect(page.locator('.t-message').filter({ hasText: '删除成功' })).toBeVisible();
    await expect(dataRows(page).filter({ hasText: updated })).toHaveCount(0);
  });
});
