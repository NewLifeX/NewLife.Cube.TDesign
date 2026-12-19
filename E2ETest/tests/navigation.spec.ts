import { expect, test } from '@playwright/test';
import { collectPageErrors } from './helpers';

test.describe('导航、菜单搜索与多标签', () => {
  /** 菜单分组的展开状态会随路由/搜索变化，先确保“系统管理”已展开再点子项 */
  async function openUserMenu(page: import('@playwright/test').Page) {
    const aside = page.locator('.t-layout__sider');
    await expect(aside.getByText('系统管理', { exact: true })).toBeVisible();
    if (!(await aside.getByText('用户', { exact: true }).count())) {
      await aside.getByText('系统管理', { exact: true }).click();
    }
    await aside.getByText('用户', { exact: true }).click();
  }

  test('侧边栏菜单可跳转到实体页面', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/home');
    await openUserMenu(page);
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.t-table')).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('Ctrl+K 打开菜单搜索并可跳转', async ({ page }) => {
    await page.goto('/home');
    await page.keyboard.press('Control+k');
    const dialog = page.locator('.t-dialog');
    await expect(dialog.getByText('搜索菜单')).toBeVisible();
    await dialog.getByPlaceholder('输入菜单名称、拼音或首字母').fill('部门');
    await dialog.locator('.menu-search-item').first().click();
    await page.waitForURL('**/Admin/Department');
    await expect(page.locator('.t-table')).toBeVisible();
  });

  test('多标签可打开、切换与关闭全部', async ({ page }) => {
    await page.goto('/home');
    await openUserMenu(page);
    await page.waitForURL('**/Admin/User');
    await expect(page.locator('.tab-strip')).toBeVisible();

    // 用菜单搜索打开第二个标签页（折叠分组在路由切换后会收起，直接点二级菜单不稳定）
    await page.keyboard.press('Control+k');
    const search = page.locator('.t-dialog:visible');
    await search.getByPlaceholder('输入菜单名称、拼音或首字母').fill('部门');
    await search.locator('.menu-search-item').first().click();
    await page.waitForURL('**/Admin/Department');

    const tabs = page.locator('.tab-strip .t-tag');
    await expect(tabs).toHaveCount(3);
    await page.getByRole('button', { name: '标签操作' }).click();
    await page.getByText('关闭全部', { exact: true }).click();
    await page.waitForURL('**/home');
  });

  test('侧栏叶子菜单图标按语义区分', async ({ page }) => {
    await page.goto('/home');
    const aside = page.locator('.t-layout__sider');
    await expect(aside.getByText('系统管理', { exact: true })).toBeVisible();

    const icons = await aside.locator('li.t-menu__item[title]').evaluateAll((items) =>
      items.map((el) => {
        const title = el.getAttribute('title') || '';
        const cls = el.querySelector('svg[class*="t-icon-"]')?.getAttribute('class') || '';
        const name = /t-icon-([a-z0-9-]+)/.exec(cls)?.[1] || '';
        return { title, name };
      }),
    );

    // 叶子菜单数量（系统管理 + 魔方管理 下可见项）
    expect(icons.length).toBeGreaterThanOrEqual(10);
    // 每个叶子菜单都必须渲染出图标
    const missing = icons.filter((item) => !item.name).map((item) => item.title);
    expect(missing, `缺少图标的菜单：${missing.join('、')}`).toEqual([]);
    // 图标标识去重后不少于叶子菜单数的一半
    const distinct = new Set(icons.map((item) => item.name)).size;
    expect(distinct).toBeGreaterThanOrEqual(Math.ceil(icons.length / 2));
  });

  test('深色模式切换并持久化到根节点', async ({ page }) => {
    await page.goto('/home');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('theme-mode', 'dark');
    await page.locator('.header-right').getByRole('button', { name: '切换到深色' }).click();
    await expect(html).toHaveAttribute('theme-mode', 'dark');
    await page.locator('.header-right').getByRole('button', { name: '切换到浅色' }).click();
    await expect(html).not.toHaveAttribute('theme-mode', 'dark');
  });

  test('个人资料与安全设置页面可访问', async ({ page }) => {
    await page.goto('/home');
    await page.locator('.header-user').click();
    await page.getByText('个人资料').click();
    await page.waitForURL('**/account/profile');
    await expect(page.getByText('个人资料').first()).toBeVisible();

    await page.goto('/account/security');
    // 页面顶部 UserNav 也含“账号安全”，取首个可见标题
    await expect(page.getByText('账号安全').first()).toBeVisible();
  });
});
