import { expect, test, type Page } from '@playwright/test';

/**
 * 页签右键菜单（对齐最新 Vue 皮肤）：动作作用于目标标签，
 * 固定首页不可单独关闭，没有可关闭目标时对应项置灰。
 */
test.describe('页签右键菜单', () => {
  function tab(page: Page, title: string) {
    return page.locator('.tab-strip [role="tab"]').filter({ hasText: title }).first();
  }

  async function openTabs(page: Page) {
    await page.goto('/home');
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();
    await page.goto('/Admin/Department');
    await expect(page.locator('.t-table')).toBeVisible();
    await expect(page.locator('.tab-strip [role="tab"]')).toHaveCount(3);
  }

  test('右键首页：关闭当前置灰，刷新与关闭其他可用', async ({ page }) => {
    await page.goto('/home');
    await page.goto('/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();

    // 固定首页不可单独关闭；存在其他可关闭标签时，关闭其他与关闭全部可用
    await tab(page, '首页').click({ button: 'right' });
    const menu = page.locator('.tab-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-action="refresh"]')).toBeEnabled();
    await expect(menu.locator('[data-action="close"]')).toBeDisabled();
    await expect(menu.locator('[data-action="close-others"]')).toBeEnabled();
    await expect(menu.locator('[data-action="close-all"]')).toBeEnabled();

    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    // 可关闭标签自己：没有其他可关闭标签时，关闭其他置灰
    await tab(page, '用户').click({ button: 'right' });
    await expect(menu.locator('[data-action="close"]')).toBeEnabled();
    await expect(menu.locator('[data-action="close-others"]')).toBeDisabled();
    await expect(menu.locator('[data-action="close-all"]')).toBeEnabled();
    await page.keyboard.press('Escape');

    // 打开第三个标签后首页的关闭其他仍可用
    await page.goto('/Admin/Department');
    await expect(page.locator('.tab-strip [role="tab"]')).toHaveCount(3);
    await tab(page, '首页').click({ button: 'right' });
    await expect(menu.locator('[data-action="close"]')).toBeDisabled();
    await expect(menu.locator('[data-action="close-others"]')).toBeEnabled();
  });

  test('动作作用于目标标签：刷新、关闭其他、关闭当前、关闭全部', async ({ page }) => {
    await openTabs(page);

    // 目标不是当前标签：刷新旧标签会先切到目标
    await tab(page, '用户').click({ button: 'right' });
    await page.locator('.tab-context-menu [data-action="refresh"]').click();
    await page.waitForURL('**/Admin/User');
    await expect(tab(page, '用户')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.tab-strip [role="tab"]')).toHaveCount(3);

    // 目标不是当前标签：关闭其他保留首页与目标，并切到目标
    await page.goto('/Admin/Department');
    await expect(page.locator('.t-table')).toBeVisible();
    await tab(page, '用户').click({ button: 'right' });
    await page.locator('.tab-context-menu [data-action="close-others"]').click();
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.tab-strip [role="tab"]')).toHaveCount(2);
    await expect(page.locator('.tab-strip [role="tab"]').filter({ hasText: '部门' })).toHaveCount(0);
    await expect(tab(page, '用户')).toHaveAttribute('aria-selected', 'true');

    // 关闭当前用户标签，回到固定首页
    await tab(page, '用户').click({ button: 'right' });
    await page.locator('.tab-context-menu [data-action="close"]').click();
    await page.waitForURL('**/home');
    await expect(page.locator('.tab-strip')).toHaveCount(0);

    // 重新打开多个标签后，对首页执行关闭全部仍保留首页
    await page.goto('/Admin/User');
    await page.goto('/Admin/Department');
    await tab(page, '首页').click({ button: 'right' });
    await page.locator('.tab-context-menu [data-action="close-all"]').click();
    await page.waitForURL('**/home');
    await expect(page.locator('.tab-strip')).toHaveCount(0);
  });

  test('Shift+F10 打开目标页签的菜单，Enter 可激活页签', async ({ page }) => {
    await openTabs(page);

    await tab(page, '首页').focus();
    await page.keyboard.press('Shift+F10');
    const menu = page.locator('.tab-context-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('role', 'menu');
    await expect(menu.locator('[role="menuitem"]')).toHaveCount(4);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    await tab(page, '用户').focus();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/Admin/User');
    await expect(tab(page, '用户')).toHaveAttribute('aria-selected', 'true');
  });
});
