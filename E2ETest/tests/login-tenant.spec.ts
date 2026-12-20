import { expect, test, type Page } from '@playwright/test';

/**
 * 登录前租户识别、登录页租户提示与切换、品牌/默认语言随租户变化（SPA-71 / SPA-75）。
 * 使用匿名上下文与路由桩，不依赖宿主是否开启多租户。
 */
const tenants = [
  { id: 1, code: 'acme', name: 'Acme 公司' },
  { id: 2, code: 'beta', name: 'Beta 公司' },
];

function notFound(): never {
  throw new Error('未知租户');
}

function configOf(tenant: string) {
  if (tenant === 'beta') {
    return {
      enableTenant: true,
      code: 'beta',
      tenantName: 'Beta 公司',
      loginShowTenant: true,
      loginTenantSwitch: true,
      tenants,
      login: { password: true, sms: false, mail: false, captcha: false },
      register: { enabled: false, password: false },
      oauth: [],
    };
  }
  if (tenant === 'acme') {
    return {
      enableTenant: true,
      code: 'acme',
      tenantName: 'Acme 公司',
      loginShowTenant: true,
      loginTenantSwitch: true,
      tenants,
      login: { password: true, sms: false, mail: false, captcha: false },
      register: { enabled: false, password: false },
      oauth: [],
    };
  }
  return notFound();
}

function siteOf(tenant: string) {
  if (tenant === 'beta') {
    return {
      name: 'Beta 管理平台',
      copyright: 'Beta Copyright',
      language: { current: 'en-US', default: 'en-US', options: [{ name: 'en-US', nativeName: 'English', englishName: 'English' }] },
    };
  }
  return {
    name: 'Acme 管理平台',
    copyright: 'Acme Copyright',
    language: { current: 'zh-CN', default: 'zh-CN', options: [{ name: 'zh-CN', nativeName: '简体中文', englishName: 'Chinese' }] },
  };
}

async function mockTenantApi(page: Page, requests: string[] = []) {
  await page.route('**/Auth/LoginConfig*', async (route) => {
    const url = new URL(route.request().url());
    const tenant = url.searchParams.get('tenant') || 'acme';
    requests.push(url.pathname + url.search);
    if (tenant === 'bad') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 404, message: '租户不存在' }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, data: configOf(tenant) }),
    });
  });
  await page.route('**/Cube/Site*', async (route) => {
    const url = new URL(route.request().url());
    const tenant = url.searchParams.get('tenant') || 'acme';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 0, data: siteOf(tenant) }),
    });
  });
}

test.describe('登录页租户上下文与品牌', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('显示当前租户并可在登录页切换，品牌与默认语言随租户变化', async ({ page }) => {
    const requests: string[] = [];
    await mockTenantApi(page, requests);

    await page.goto('/login?tenant=acme');
    const context = page.locator('[data-testid="login-tenant-context"]');
    await expect(context).toBeVisible();
    await expect(context).toContainText('正在登录：Acme 公司');
    await expect(page.locator('.hero-brand-text strong')).toHaveText('Acme 管理平台');
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');

    const select = context.locator('[data-testid="login-tenant-switch"]');
    await expect(select).toBeVisible();
    await select.click();
    await page.locator('.t-select-option').filter({ hasText: 'Beta 公司' }).click();

    // Beta 站点的默认语言是英文，切换后提示与静态文案同步为英文
    await expect(context).toContainText('Signing in to: Beta 公司');
    await expect(page.locator('.hero-brand-text strong')).toHaveText('Beta 管理平台');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US');
    await expect(page.locator('.login-footer')).toContainText('Beta Copyright');
    expect(requests).toContain('/Auth/LoginConfig?tenant=beta');
  });

  test('非法租户明确提示且不静默落到其他租户', async ({ page }) => {
    await mockTenantApi(page);
    await page.goto('/login?tenant=bad');
    const error = page.locator('[data-testid="login-config-error"]');
    await expect(error).toBeVisible();
    await expect(error).toContainText('租户不存在');
    await expect(page.locator('[data-testid="login-tenant-context"]')).toHaveCount(0);
  });

  test('390px 窄屏租户条与下拉不产生页面级横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockTenantApi(page);
    await page.goto('/login?tenant=acme');
    const context = page.locator('[data-testid="login-tenant-context"]');
    await expect(context).toBeVisible();
    await expect(context.locator('[data-testid="login-tenant-switch"]')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
