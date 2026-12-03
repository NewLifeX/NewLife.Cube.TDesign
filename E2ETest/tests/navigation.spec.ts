import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

test.describe('导航、菜单搜索与多标签', () => {
  test('侧边栏菜单可跳转到实体页面', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/home');
    const aside = page.locator('.t-layout__sider');
    await expect(aside.getByText('教务系统', { exact: true })).toBeVisible();
    await aside.getByText('教务系统', { exact: true }).click();
    await aside.getByText('学生', { exact: true }).click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.t-table')).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('Ctrl+K 打开菜单搜索并可跳转', async ({ page }) => {
    await page.goto('/home');
    await page.keyboard.press('Control+k');
    const dialog = page.locator('.t-dialog');
    await expect(dialog.getByText('搜索菜单')).toBeVisible();
    await dialog.getByPlaceholder('输入菜单名称、拼音或首字母').fill('学生');
    await dialog.locator('.menu-search-item').first().click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.t-table')).toBeVisible();
  });

  test('多标签可打开、切换与关闭全部', async ({ page }) => {
    await page.goto('/home');
    const aside = page.locator('.t-layout__sider');
    await aside.getByText('教务系统', { exact: true }).click();
    await aside.getByText('学生', { exact: true }).click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.tab-strip')).toBeVisible();
    await aside.getByText('班级', { exact: true }).click();
    await page.waitForURL('**/School/Class');

    const tabs = page.locator('.tab-strip .t-tag');
    await expect(tabs).toHaveCount(3);
    await page.getByRole('button', { name: '更多' }).click();
    await page.getByText('关闭全部', { exact: true }).click();
    await page.waitForURL('**/home');
  });

  test('深色模式切换并持久化到根节点', async ({ page }) => {
    await page.goto('/home');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('theme-mode', 'dark');
    await page.locator('.header-right').getByTitle('切换到深色').click();
    await expect(html).toHaveAttribute('theme-mode', 'dark');
    await page.locator('.header-right').getByTitle('切换到浅色').click();
    await expect(html).not.toHaveAttribute('theme-mode', 'dark');
  });

  test('个人资料与安全设置页面可访问', async ({ page }) => {
    await page.goto('/home');
    await page.locator('.header-user').click();
    await page.getByText('个人资料').click();
    await page.waitForURL('**/account/profile');
    await expect(page.getByText('个人资料').first()).toBeVisible();

    await page.goto('/account/security');
    await expect(page.getByText('账号安全')).toBeVisible();
  });
});
