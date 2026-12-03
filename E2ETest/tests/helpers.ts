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
