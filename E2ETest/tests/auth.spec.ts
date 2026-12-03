import { expect, test } from '@playwright/test';
import { collectPageErrors, expectMessage } from './helpers';

test.use({ storageState: { cookies: [], origins: [] } });

async function login(page: import('@playwright/test').Page, username = 'admin', password = 'admin') {
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(username);
  await page.getByPlaceholder('请输入密码').fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
}

test.describe('认证与会话', () => {
  test('登录页加载正常且无脚本错误', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/login');
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();
    await expect(page.getByPlaceholder('请输入密码')).toBeVisible();
    await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('空表单提交给出提示且不跳转', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expectMessage(page, '请输入用户名和密码');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('错误密码提示失败并停留在登录页', async ({ page }) => {
    await login(page, 'admin', 'e2e-wrong-password');
    await expect(page.locator('.t-message')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('密码登录成功进入工作台并加载菜单', async ({ page }) => {
    await login(page);
    await page.waitForURL('**/home');
    await expect(page.locator('.t-layout__header')).toBeVisible();
    const aside = page.locator('.t-layout__sider');
    await expect(aside.getByText('教务系统', { exact: true })).toBeVisible();
    await expect(aside.getByText('系统管理', { exact: true })).toBeVisible();
  });

  test('未登录访问受保护页面跳转登录页', async ({ page }) => {
    await page.goto('/School/Student');
    await page.waitForURL(/\/login/);
    await expect(page.getByPlaceholder('请输入用户名')).toBeVisible();
  });

  test('登录后回跳到原访问页面', async ({ page }) => {
    await page.goto('/School/Student');
    await page.waitForURL(/\/login/);
    await page.getByPlaceholder('请输入用户名').fill('admin');
    await page.getByPlaceholder('请输入密码').fill('admin');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await page.waitForURL('**/School/Student');
    await expect(page.locator('.t-table')).toBeVisible();
  });

  test('注册页加载并校验密码', async ({ page }) => {
    await page.goto('/register');
    await expect(page.getByRole('heading', { name: '注册账号' })).toBeVisible();
    await page.getByRole('button', { name: '立即注册' }).click();
    await expectMessage(page, /请输入密码/);

    const passwords = page.locator('input[type="password"]');
    await passwords.nth(0).fill('abc12345');
    await passwords.nth(1).fill('abc12346');
    await page.getByRole('button', { name: '立即注册' }).click();
    await expectMessage(page, '两次密码不一致');
  });

  test('找回密码页可打开', async ({ page }) => {
    await page.goto('/forgot-password');
    await expect(page.getByRole('heading', { name: '重置密码' })).toBeVisible();
  });

  test('退出登录后回到登录页且受保护页面不可访问', async ({ page }) => {
    await login(page);
    await page.waitForURL('**/home');
    await page.locator('.header-user').click();
    await page.getByText('退出登录').click();
    await page.waitForURL(/\/login/);
    await page.goto('/School/Student');
    await page.waitForURL(/\/login/);
  });
});
