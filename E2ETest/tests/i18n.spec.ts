/**
 * 多语言即时切换（《皮肤功能清单》§6.3 J-01）
 */
import { expect, test } from '@playwright/test';

test.describe('多语言', () => {
  test('切换英文后 html lang 与菜单/列头同步', async ({ page }) => {
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
    await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toBeVisible();

    await page.locator('button[title="简体中文"]').click();
    await page.getByText('English', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.locator('.t-layout__sider').getByText('System', { exact: true })).toBeVisible();
    await expect(page.locator('.t-layout__sider').getByText('系统管理', { exact: true })).toHaveCount(0);
    await expect(page.locator('.t-table thead th').filter({ hasText: 'Name' }).first()).toBeVisible();
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' })).toHaveCount(0);

    await page.locator('button[title="English"]').click();
    await page.getByText('简体中文', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
    await expect(page.locator('.t-table thead th').filter({ hasText: '名称' }).first()).toBeVisible();
  });
});
