import { chromium } from '@playwright/test';
import fs from 'node:fs';

/** 登录一次并保存会话，供各 spec 复用 */
export default async function globalSetup() {
  const baseURL = process.env.E2E_BASE_URL || 'http://localhost:7120';
  const username = process.env.ADMIN_USER || 'admin';
  const password = process.env.ADMIN_PASS || 'admin';

  fs.mkdirSync('.auth', { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ baseURL, locale: 'zh-CN' });
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(username);
  await page.getByPlaceholder('请输入密码').fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/home');
  // 等待菜单加载完成，确保登录态与权限就绪
  await page.getByText('系统管理', { exact: true }).first().waitFor();
  await page.context().storageState({ path: '.auth/admin.json' });
  await browser.close();
}
