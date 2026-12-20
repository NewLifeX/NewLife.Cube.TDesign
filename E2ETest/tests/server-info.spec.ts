import { expect, test } from '@playwright/test';

/**
 * 服务器信息页（SPA-65 / SPA-55n）：一屏概览 + 细节弹层；
 * 不提供独立系统诊断、内存回收或重启入口。
 */
test.describe('服务器信息', () => {
  test('概览与服务器变量、进程模块可查看，且无诊断/回收/重启入口', async ({ page }) => {
    await page.goto('/Admin/Index/Main');
    await expect(page.getByRole('heading', { name: '服务器信息' })).toBeVisible();
    const grid = page.locator('.server-grid');
    await expect(grid).toBeVisible();
    await expect(grid).toContainText('系统信息');
    await expect(grid).toContainText('处理器');
    await expect(grid).toContainText('内存');
    await expect(grid).toContainText('MB');
    await expect(page.locator('.server-actions button')).toHaveCount(4);

    await page.locator('.server-actions button').filter({ hasText: '服务器变量' }).click();
    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.t-table tbody tr').first()).toBeVisible();
    await dialog.locator('.t-dialog__close').click();
    await expect(dialog).toHaveCount(0);

    await page.locator('.server-actions button').filter({ hasText: '进程模块' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.t-table tbody tr').first()).toBeVisible();
    await dialog.locator('.t-dialog__close').click();

    const pageText = await page.locator('.server-page').innerText();
    expect(pageText).not.toContain('系统诊断');
    expect(pageText).not.toContain('回收内存');
    expect(pageText).not.toContain('重启');
  });
});
