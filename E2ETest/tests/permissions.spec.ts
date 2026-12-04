/**
 * 角色菜单差异（《皮肤功能清单》§6.3）
 */
import { expect, test } from '@playwright/test';
import { pageDelete, uniqueName } from './helpers';

test.describe('角色与权限', () => {
  test('受限账号菜单受限且直接访问实体页被拒', async ({ page, browser }) => {
    test.setTimeout(120_000);
    const name = uniqueName('e2e6_low');
    const created = await page.request.post('/api/Admin/User', {
      data: { Name: name, Password: 'admin123', DisplayName: 'E2E受限账号', Sex: 1, Enable: true, RoleId: 3 },
    });
    const user = (await created.json()).data;

    const context = await browser.newContext({
      baseURL: 'http://localhost:7120',
      storageState: { cookies: [], origins: [] },
    });
    try {
      const low = await context.newPage();
      await low.goto('/login');
      await low.getByPlaceholder('请输入用户名').fill(name);
      await low.getByPlaceholder('请输入密码').fill('admin123');
      await low.getByRole('button', { name: '登录', exact: true }).click();
      await low.waitForURL('**/home', { timeout: 20_000 });

      const sider = low.locator('.t-layout__sider');
      await expect(sider.getByText('用户', { exact: true })).toHaveCount(0);
      await expect(sider.getByText('角色', { exact: true })).toHaveCount(0);

      // 直接访问用户管理：接口 403，页面提示无权限且列表为空
      await low.goto('/Admin/User');
      await expect(low.getByText('没有查看权限')).toBeVisible({ timeout: 15_000 });
      await expect(low.getByText(/共 0 条/)).toBeVisible();
      await expect(low.getByRole('button', { name: '新增' })).toHaveCount(0);
    } finally {
      await context.close();
      await pageDelete(page, `/api/Admin/User/${user.id}`);
    }
  });
});
