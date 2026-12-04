/**
 * 搜索区控件覆盖（《皮肤功能清单》§6.3）
 *
 * 验证关键字、布尔、枚举、数据源多选、日期区间、地区级联与数值输入。
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { dataRows, pageDelete, searchItem, uniqueName } from './helpers';

const USER = '/api/Admin/User';

async function createUser(page: Page, name: string, extra: Record<string, unknown> = {}) {
  const res = await page.request.post(USER, {
    data: { Name: name, Password: 'admin123', DisplayName: name, Sex: 1, Enable: true, RoleId: 3, ...extra },
  });
  const json = await res.json();
  expect(json.code, JSON.stringify(json)).toBe(0);
  return json.data as Record<string, unknown>;
}

async function search(page: Page) {
  await page.locator('.search-bar').getByRole('button', { name: '查询' }).click();
}

async function gotoUser(page: Page) {
  await page.goto('/Admin/User');
  await expect(page.locator('.t-table')).toBeVisible();
}

async function pickDate(page: Page, item: Locator, day?: 'today' | number, nextMonth = false) {
  await item.locator('input').first().click();
  const panel = page.locator('.t-date-picker__panel:visible');
  await expect(panel).toBeVisible();
  if (nextMonth) await panel.locator('.t-pagination-mini__next').click();
  if (day === 'today') await panel.locator('.t-date-picker__cell--now').click();
  else if (typeof day === 'number') {
    await panel.locator('.t-date-picker__cell[type="current-month"]').filter({ hasText: new RegExp(`^${day}$`) }).first().click();
  }
  await panel.getByRole('button', { name: '确定' }).click();
  await expect(panel).toHaveCount(0);
}

test.describe('搜索区控件', () => {
  test('模糊关键字与重置', async ({ page }) => {
    const prefix = uniqueName('e2e6-kw');
    const other = uniqueName('e2e6-kw-other');
    const hit = await createUser(page, prefix);
    const miss = await createUser(page, other);
    try {
      await gotoUser(page);
      await searchItem(page, '关键字').locator('input').fill(prefix);
      await search(page);
      await expect(dataRows(page).filter({ hasText: prefix })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: other })).toHaveCount(0);

      await page.locator('.search-bar').getByRole('button', { name: '重置' }).click();
      await expect(searchItem(page, '关键字').locator('input')).toHaveValue('');
      await expect(dataRows(page).filter({ hasText: other })).toHaveCount(1);
    } finally {
      await pageDelete(page, `${USER}/${hit.id}`);
      await pageDelete(page, `${USER}/${miss.id}`);
    }
  });

  test('布尔单选按启用状态过滤', async ({ page }) => {
    const prefix = uniqueName('e2e6-bool');
    const enabled = await createUser(page, `${prefix}-on`, { Enable: true });
    const disabled = await createUser(page, `${prefix}-off`, { Enable: false });
    try {
      await gotoUser(page);
      await page.getByRole('button', { name: /更多筛选/ }).click();
      await searchItem(page, '启用').getByText('否', { exact: true }).click();
      await search(page);
      await expect(dataRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(0);

      await searchItem(page, '启用').getByText('是', { exact: true }).click();
      await search(page);
      await expect(dataRows(page).filter({ hasText: `${prefix}-on` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-off` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${enabled.id}`);
      await pageDelete(page, `${USER}/${disabled.id}`);
    }
  });

  test('枚举单选按性别过滤', async ({ page }) => {
    const prefix = uniqueName('e2e6-sex');
    const male = await createUser(page, `${prefix}-m`, { Sex: 1 });
    const female = await createUser(page, `${prefix}-f`, { Sex: 2 });
    try {
      await gotoUser(page);
      const item = searchItem(page, '性别');
      await item.locator('.t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '男' }).first().click();
      await search(page);
      const row = dataRows(page).filter({ hasText: `${prefix}-m` });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText('男');
      await expect(dataRows(page).filter({ hasText: `${prefix}-f` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${male.id}`);
      await pageDelete(page, `${USER}/${female.id}`);
    }
  });

  test('数据源多选按角色过滤', async ({ page }) => {
    const prefix = uniqueName('e2e6-role');
    const normal = await createUser(page, `${prefix}-n`, { RoleId: 3 });
    const guest = await createUser(page, `${prefix}-g`, { RoleId: 4 });
    try {
      await gotoUser(page);
      const item = searchItem(page, '角色');
      await item.locator('.t-select').click();
      await page.locator('.t-select-option:visible').filter({ hasText: '普通用户' }).first().click();
      await page.keyboard.press('Escape');
      await expect(item.locator('.t-tag')).toContainText('普通用户');
      await search(page);
      await expect(dataRows(page).filter({ hasText: `${prefix}-n` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-g` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${normal.id}`);
      await pageDelete(page, `${USER}/${guest.id}`);
    }
  });

  test('日期区间按起止两端过滤', async ({ page }) => {
    await page.goto('/Admin/UserStat');
    await expect(page.locator('.t-table')).toBeVisible();
    const item = searchItem(page, '统计日期');
    const inputs = item.locator('input');

    // 今天 → 今天：命中今日统计
    await pickDate(page, item.locator('.t-input__wrap').nth(0), 'today');
    await pickDate(page, item.locator('.t-input__wrap').nth(1), 'today');
    await expect(inputs.nth(0)).toHaveValue(/\d{4}-\d{2}-\d{2}/);
    await expect(inputs.nth(1)).toHaveValue(/\d{4}-\d{2}-\d{2}/);
    await search(page);
    await expect(dataRows(page).first()).toBeVisible();

    // 下月 5 日 → 下月 15 日：无数据，验证 dtStart/dtEnd 均透传
    await pickDate(page, item.locator('.t-input__wrap').nth(0), 5, true);
    await pickDate(page, item.locator('.t-input__wrap').nth(1), 15, true);
    await search(page);
    await expect(page.getByText('没有匹配的数据')).toBeVisible();
    await expect(dataRows(page)).toHaveCount(0);
  });

  test('地区级联按省市区过滤', async ({ page }) => {
    const prefix = uniqueName('e2e6-area');
    const beijing = await createUser(page, `${prefix}-bj`, { AreaId: 110101 });
    const shanghai = await createUser(page, `${prefix}-sh`, { AreaId: 310101 });
    try {
      await gotoUser(page);
      await page.getByRole('button', { name: /更多筛选/ }).click();
      const item = searchItem(page, '地区');
      const selects = item.locator('.area-search .t-select');
      await selects.nth(0).click();
      await page.locator('.t-select-option:visible').filter({ hasText: '北京' }).first().click();
      await selects.nth(1).click();
      await page.locator('.t-select-option:visible').filter({ hasText: '市辖区' }).first().click();
      await selects.nth(2).click();
      await page.locator('.t-select-option:visible').filter({ hasText: '东城' }).first().click();
      await search(page);
      await expect(dataRows(page).filter({ hasText: `${prefix}-bj` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-sh` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `${USER}/${beijing.id}`);
      await pageDelete(page, `${USER}/${shanghai.id}`);
    }
  });

  test('数值输入按用户过滤（宿主无数值区间搜索项）', async ({ page }) => {
    const prefix = uniqueName('e2e6-num');
    const own = await page.request
      .post('/api/Admin/Parameter', { data: { Name: `${prefix}-own`, Kind: 0, UserId: 1, Ex1: 0, Ex2: 0, Ex3: 0 } })
      .then((res) => res.json());
    const other = await page.request
      .post('/api/Admin/Parameter', { data: { Name: `${prefix}-other`, Kind: 0, UserId: 99999, Ex1: 0, Ex2: 0, Ex3: 0 } })
      .then((res) => res.json());
    expect(own.code).toBe(0);
    expect(other.code).toBe(0);
    try {
      await page.goto('/Admin/Parameter');
      await expect(page.locator('.t-table')).toBeVisible();
      const item = searchItem(page, '用户');
      const input = item.locator('input').first();
      await input.fill('1');
      await input.press('Enter');
      await search(page);
      await expect(dataRows(page).filter({ hasText: `${prefix}-own` })).toHaveCount(1);
      await expect(dataRows(page).filter({ hasText: `${prefix}-other` })).toHaveCount(0);
    } finally {
      await pageDelete(page, `/api/Admin/Parameter/${own.data.id}`);
      await pageDelete(page, `/api/Admin/Parameter/${other.data.id}`);
    }
  });
});
