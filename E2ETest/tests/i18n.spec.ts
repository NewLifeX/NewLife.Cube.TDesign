/**
 * 多语言即时切换（《皮肤功能清单》§6.3 J-01）
 */
import { expect, test } from '@playwright/test';

test.describe('多语言', () => {
  test('切换英文后 html lang、菜单、列头与静态按钮同步', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
    await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toBeVisible();
    const toolbar = page.locator('.toolbar');
    await expect(toolbar.getByText('新增', { exact: true }).first()).toBeVisible();

    await page.locator('button[title="简体中文"]').click();
    await page.getByText('English', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.locator('.t-layout__sider').getByText('System', { exact: true })).toBeVisible();
    await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toHaveCount(0);
    await expect(page.locator('.t-table thead th').filter({ hasText: 'Name' }).first()).toBeVisible();
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' })).toHaveCount(0);
    // 皮肤静态文案走词表：工具栏按钮随语言切换
    await expect(toolbar.getByText('New', { exact: true }).first()).toBeVisible();
    await expect(toolbar.getByText('新增', { exact: true })).toHaveCount(0);

    await page.locator('button[title="English"]').click();
    await page.getByText('简体中文', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
    await expect(toolbar.getByText('新增', { exact: true }).first()).toBeVisible();
  });
});
