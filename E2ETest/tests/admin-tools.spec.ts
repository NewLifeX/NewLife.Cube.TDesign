/**
 * 系统管理特殊页（《皮肤功能清单》H-06）：数据库结构、值集与工具入口。
 */
import { expect, test } from '@playwright/test';

test.describe('系统工具', () => {
  test('数据库结构、值集与更多工具入口可用', async ({ page }) => {
    await page.goto('/admin/tools');
    await expect(page.getByRole('heading', { name: '系统工具' })).toBeVisible();

    // 数据库列表来自 /api/Admin/Db，至少有一条连接（类型是 DbType 枚举值，版本为驱动版本）
    const dbTable = page.locator('.t-table').first();
    await expect(dbTable.locator('tbody tr').first()).toBeVisible();
    await expect(dbTable.locator('tbody tr').first()).toContainText(/Cube/i);

    // 选中数据库后加载表结构
    await expect(page.getByText('数据表', { exact: true }).first()).toBeVisible();
    await page.locator('.t-radio-button').filter({ hasText: '结构差异' }).click();
    // 有差异时渲染“多出字段”列，无差异时显示结构一致提示，二者互斥
    await expect(page.getByText('数据库与实体模型结构一致').or(page.getByText('多出字段', { exact: true }))).toBeVisible();

    // 值集页签（TDesign 页签无 role=tab，用精确文本定位）
    await page.getByText('值集', { exact: true }).first().click();
    await expect(page.getByPlaceholder('搜索值集编码或名称')).toBeVisible();

    // 更多工具入口
    await page.getByText('更多工具', { exact: true }).first().click();
    await expect(page.getByText('定时作业', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('工作台部件', { exact: true }).first()).toBeVisible();
  });
});
