import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:7120';

/** 生成带唯一后缀的测试数据名称，避免与真实数据冲突 */
export function uniqueName(prefix = 'E2E') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 收集页面异常。
 * 忽略“Failed to load resource”，可选的图表/辅助接口在部分页面本来就可能不存在。
 */
export function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (text.includes('Failed to load resource')) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

/** 等待 TDesign 全局消息出现 */
export async function expectMessage(page: Page, text: string | RegExp) {
  const message = page.locator('.t-message').filter({ hasText: text }).first();
  await expect(message).toBeVisible();
}

/** 列表数据行 */
export function tableRows(page: Page) {
  return page.locator('.t-table tbody tr').filter({ hasNotText: '暂无数据' });
}

/** 通过 API 创建数据，要求返回 code=0 */
export async function apiCreate(ctx: APIRequestContext, path: string, data: Record<string, unknown>) {
  const res = await ctx.post(path, { data });
  expect(res.ok(), `POST ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `POST ${path}: ${JSON.stringify(json)}`).toBe(0);
  return json.data;
}

/** 通过 API 删除数据（容忍已不存在） */
export async function apiDelete(ctx: APIRequestContext, path: string) {
  const res = await ctx.delete(path);
  return res.ok();
}

/** 用页面请求上下文删除数据（复用登录态） */
export async function pageDelete(page: Page, path: string) {
  const res = await page.request.delete(path);
  return res.ok();
}

/** 按关键字查询接口数据（用于断言落库/清理） */
export async function apiFind(page: Page, path: string, keyword: string) {
  const res = await page.request.get(path, { params: { pageIndex: 0, pageSize: 100, q: keyword } });
  expect(res.ok(), `GET ${path} HTTP ${res.status()}`).toBeTruthy();
  const json = await res.json();
  expect(json.code, `GET ${path}: ${JSON.stringify(json)}`).toBe(0);
  return (json.data ?? []) as Array<Record<string, unknown>>;
}

/** 真实数据行（排除空状态提示行） */
export function dataRows(page: Page) {
  return page.locator('.t-table tbody tr').filter({ hasNotText: '暂无数据' }).filter({ hasNotText: '没有匹配的数据' });
}

/** 搜索区表单项（按标签精确定位） */
export function searchItem(page: Page, label: string) {
  return page
    .locator('.search-bar .t-form__item')
    .filter({ has: page.locator('.t-form__label label', { hasText: new RegExp(`^${label}$`) }) })
    .first();
}

/** 弹窗表单项（按标签定位；必填项 label 不带星号，星号在控件上） */
export function dialogItem(page: Page, dialog: import('@playwright/test').Locator, label: string) {
  return dialog
    .locator('.t-form__item')
    .filter({ has: page.locator('.t-form__label label', { hasText: new RegExp(`^${label}$`) }) })
    .first();
}

/** 弹窗表单项里的文本控件（排除 FieldInput 内置的隐藏文件输入） */
export function dialogInput(page: Page, dialog: import('@playwright/test').Locator, label: string) {
  return dialogItem(page, dialog, label).locator('input:not([type="file"])').first();
}
