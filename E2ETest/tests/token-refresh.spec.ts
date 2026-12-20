import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

const username = process.env.ADMIN_USER || 'admin';
const password = process.env.ADMIN_PASS || 'admin';

/** 登录并可选勾选「记住登录状态」 */
async function login(page: Page, remember: boolean) {
  await page.goto('/login');
  await page.getByPlaceholder('请输入用户名').fill(username);
  await page.getByPlaceholder('请输入密码').fill(password);
  if (remember) {
    const checkbox = page.locator('.t-checkbox').filter({ hasText: '记住登录状态' });
    await checkbox.click();
  }
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.waitForURL('**/home');
}

function refreshState(page: Page) {
  return page.evaluate(() => ({
    refreshToken: localStorage.getItem('cube.tdesign.refreshToken'),
    user: localStorage.getItem('cube.tdesign.tokenRefreshUser'),
    eligible: localStorage.getItem('cube.tdesign.tokenRefreshEligible'),
  }));
}

test.describe('记住登录、令牌续期与 SSO 刷新凭据', () => {
  test('勾选记住登录保存刷新会话，退出后清理', async ({ page }) => {
    await login(page, true);
    await expect(page.locator('.t-layout__header')).toBeVisible();

    await expect
      .poll(async () => (await refreshState(page)).refreshToken)
      .toBeTruthy();
    const state = await refreshState(page);
    expect(state.user).toBe(username);
    expect(state.eligible).toBe('true');

    await page.locator('.header-user').click();
    await page.getByText('退出登录').click();
    await page.waitForURL(/\/login/);
    const after = await refreshState(page);
    expect(after.refreshToken).toBeNull();
    expect(after.user).toBeNull();
    expect(after.eligible).toBeNull();
  });

  test('访问令牌失效后自动刷新并重放当前页面请求', async ({ page }) => {
    await login(page, true);
    await expect(page.locator('.t-layout__header')).toBeVisible();
    await expect.poll(async () => (await refreshState(page)).refreshToken).toBeTruthy();
    const beforeRefresh = (await refreshState(page)).refreshToken;
    const beforeCookie = await page.evaluate(() => document.cookie);

    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/Auth/Refresh')) requests.push(request.url());
    });

    // 模拟访问令牌过期：让首次 /Auth/Info 返回 HTTP 401，由共享层调用 /Auth/Refresh 后重放
    let rejected = false;
    await page.route('**/Auth/Info', async (route) => {
      if (rejected) {
        await route.continue();
        return;
      }
      rejected = true;
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ code: 401, message: 'token expired (e2e)' }),
      });
    });
    await page.reload();
    await expect(page.locator('.t-layout__header')).toBeVisible({ timeout: 30000 });
    await expect(page).not.toHaveURL(/\/login/);
    await expect.poll(() => requests.length, { timeout: 20000 }).toBeGreaterThan(0);

    // 刷新令牌已轮换、访问令牌 Cookie 已更新
    await expect.poll(async () => (await refreshState(page)).refreshToken).not.toBe(beforeRefresh);
    const afterCookie = await page.evaluate(() => document.cookie);
    expect(afterCookie).not.toBe(beforeCookie);
  });

  test('SSO 回跳含 refresh_token 与 u 时建立自动续期会话并清理地址栏', async ({ page }) => {
    const response = await page.request.post('/Auth/Login', {
      data: { username, password, remember: true },
    });
    expect(response.ok()).toBeTruthy();
    const body = await response.json();
    expect(body.code, body.message).toBe(0);
    const data = body.data || {};
    const token = data.accessToken || data.access_token || data.Token;
    const refreshToken = data.refreshToken || data.refresh_token || data.RefreshToken;
    expect(token).toBeTruthy();
    expect(refreshToken).toBeTruthy();

    await page.goto('/login');
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.goto(
      `/#token=${encodeURIComponent(token)}&refresh_token=${encodeURIComponent(refreshToken)}&u=${encodeURIComponent(username)}`,
    );
    await page.waitForURL((url) => !url.pathname.startsWith('/login') && !url.hash.includes('token'), {
      timeout: 25000,
    });
    const state = await refreshState(page);
    expect(state.refreshToken).toBe(refreshToken);
    expect(state.user).toBe(username);
    expect(state.eligible).toBe('true');
    expect(page.url()).not.toContain('refresh_token=');
  });
});
