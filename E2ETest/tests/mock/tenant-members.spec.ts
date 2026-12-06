import { expect, test, type BrowserContext, type Route } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';

/**
 * SPA-63 租户成员入口 tenantId 透传的隔离 mock 浏览器验证。
 *
 * 不启动后端、不访问数据库：静态服务器只托管已构建的 web/wwwroot，
 * 所有 /api、/Cube、/Auth、/Notify 请求由 Playwright 路由拦截并返回固定数据。
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = process.env.E2E_WEB_ROOT
  ? path.resolve(process.env.E2E_WEB_ROOT)
  : path.resolve(here, '../../../NewLife.Cube.TDesign/wwwroot');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let server: http.Server;
let baseURL = '';

test.beforeAll(async () => {
  expect(fs.existsSync(path.join(webRoot, 'index.html')), `未找到构建产物：${webRoot}/index.html`).toBe(true);
  server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://mock.local');
    let filePath = path.join(webRoot, decodeURIComponent(url.pathname));
    if (!filePath.startsWith(webRoot)) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(webRoot, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  baseURL = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  if (!server) return;
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

interface RequestRecord {
  pathname: string;
  params: URLSearchParams;
}

interface MockState {
  list: RequestRecord[];
  meta: RequestRecord[];
  chart: RequestRecord[];
  detail: RequestRecord[];
  export: RequestRecord[];
  remove: RequestRecord[];
  update: RequestRecord[];
  demoList: RequestRecord[];
  demoExport: RequestRecord[];
  demoRemove: RequestRecord[];
}

interface MockOptions {
  /** 有值时列表返回业务错误（模拟后端 tenantId 守卫） */
  listError?: (params: URLSearchParams) => { code: number; message: string } | undefined;
  /** 列表请求返回前等待；用于验证切换租户后旧响应不会覆盖新租户 */
  waitList?: (params: URLSearchParams) => Promise<void> | undefined;
  /** Demo 列表请求返回前等待；用于验证普通实体页在途响应不因 URL tenantId 变化被丢弃 */
  waitDemoList?: (params: URLSearchParams) => Promise<void> | undefined;
  /** 元数据请求返回前等待；用于验证首屏 meta 在途时切换租户 */
  waitMeta?: (params: URLSearchParams) => Promise<void> | undefined;
  /** 详情请求返回前等待；用于验证在途编辑详情不回填旧弹窗 */
  waitDetail?: (params: URLSearchParams) => Promise<void> | undefined;
  /** 第 index 条更新请求返回前等待；用于验证批量操作首项在途时切租户会停止剩余请求 */
  waitUpdate?: (params: URLSearchParams, index: number) => Promise<void> | undefined;
}

const metaBody = {
  entity: { name: 'TenantUser', displayName: '租户成员', primaryKey: 'Id' },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'UserName', typeName: 'String', displayName: '用户' },
    { name: 'RoleNames', typeName: 'String', displayName: '角色' },
    { name: 'Enable', typeName: 'Boolean', displayName: '启用' },
    { name: 'CreateTime', typeName: 'DateTime', displayName: '加入时间' },
  ],
  search: [
    { name: 'TenantId', typeName: 'Int32', displayName: '租户' },
    { name: 'q', typeName: 'String', kind: 'keyword', displayName: '关键字' },
  ],
  addForm: [],
  editForm: [],
  detail: [],
  setting: { enableNavbar: true },
};

const demoMetaBody = {
  entity: { name: 'Demo', displayName: '演示', primaryKey: 'Id' },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'Name', typeName: 'String', displayName: '名称' },
    { name: 'TenantId', typeName: 'Int32', displayName: '租户' },
  ],
  search: [
    { name: 'TenantId', typeName: 'Int32', displayName: '租户' },
    { name: 'q', typeName: 'String', kind: 'keyword', displayName: '关键字' },
  ],
  addForm: [],
  editForm: [],
  detail: [],
  setting: { enableNavbar: true },
};

function fulfillJson(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
}

async function installMocks(context: BrowserContext, options: MockOptions = {}): Promise<MockState> {
  const state: MockState = { list: [], meta: [], chart: [], detail: [], export: [], remove: [], update: [], demoList: [], demoExport: [], demoRemove: [] };

  await context.route(/\/api\//, async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    const normalized = pathname.toLowerCase();
    const method = route.request().method();
    if (normalized === '/api/admin/demo/meta') {
      return fulfillJson(route, { code: 0, data: demoMetaBody });
    }
    if (normalized === '/api/admin/demo/charts') {
      return fulfillJson(route, { code: 0, data: [] });
    }
    if (normalized === '/api/admin/demo/export') {
      state.demoExport.push({ pathname, params: url.searchParams });
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: 'mock-export' });
    }
    if (normalized === '/api/admin/demo') {
      if (method === 'DELETE') {
        state.demoRemove.push({ pathname, params: url.searchParams });
        return fulfillJson(route, { code: 0, data: 0 });
      }
      state.demoList.push({ pathname, params: url.searchParams });
      await options.waitDemoList?.(url.searchParams);
      const tenantFilter = url.searchParams.get('TenantId');
      const filteredIndex = state.demoList.filter((item) => item.params.get('TenantId') === '9').length;
      return fulfillJson(route, {
        code: 0,
        data: [{ Id: 1, Name: tenantFilter === '9' ? `demo-filtered-9-${filteredIndex}` : 'demo-9', TenantId: 9 }],
        page: { pageIndex: 1, pageSize: 20, totalCount: 1 },
      });
    }
    if (normalized === '/api/admin/tenantuser/meta') {
      state.meta.push({ pathname, params: url.searchParams });
      await options.waitMeta?.(url.searchParams);
      return fulfillJson(route, { code: 0, data: metaBody });
    }
    if (normalized === '/api/admin/tenantuser/charts') {
      state.chart.push({ pathname, params: url.searchParams });
      return fulfillJson(route, { code: 0, data: [] });
    }
    if (normalized === '/api/admin/tenantuser/export') {
      state.export.push({ pathname, params: url.searchParams });
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/octet-stream' }, body: 'mock-export' });
    }
    if (normalized === '/api/admin/tenantuser') {
      if (method === 'DELETE') {
        state.remove.push({ pathname, params: url.searchParams });
        return fulfillJson(route, { code: 0, data: 0 });
      }
      state.list.push({ pathname, params: url.searchParams });
      const error = options.listError?.(url.searchParams);
      if (error) return fulfillJson(route, error);
      await options.waitList?.(url.searchParams);
      const tenantId = url.searchParams.get('tenantId') || '';
      const q = url.searchParams.get('q') || '';
      const pageIndex = Number(url.searchParams.get('pageIndex') || '1');
      const label = tenantId ? `member-${tenantId}` : 'unscoped';
      const rows = Array.from({ length: 20 }, (_, index) => ({
        Id: (pageIndex - 1) * 20 + index + 1,
        UserName: label,
        RoleNames: q ? `role-${q}` : 'member',
        Enable: true,
        CreateTime: '2026-01-01 00:00:00',
      }));
      return fulfillJson(route, {
        code: 0,
        data: rows,
        page: { pageIndex, pageSize: 20, totalCount: 100 },
      });
    }
    const itemMatch = /^\/api\/Admin\/TenantUser\/(\d+)$/i.exec(pathname);
    if (itemMatch) {
      if (method === 'DELETE') {
        state.remove.push({ pathname, params: url.searchParams });
        return fulfillJson(route, { code: 0, data: 0 });
      }
      if (method === 'PUT') {
        const index = state.update.length;
        state.update.push({ pathname, params: url.searchParams });
        await options.waitUpdate?.(url.searchParams, index);
        return fulfillJson(route, { code: 0, data: 0 });
      }
      state.detail.push({ pathname, params: url.searchParams });
      await options.waitDetail?.(url.searchParams);
      return fulfillJson(route, {
        code: 0,
        data: { Id: Number(itemMatch[1]), UserName: 'OLD_DETAIL', RoleNames: 'old-tenant', Enable: true, CreateTime: '2026-01-01 00:00:00' },
      });
    }
    return fulfillJson(route, { code: 0, data: null });
  });

  await context.route(/\/Cube\/Site/, (route) => fulfillJson(route, { code: 0, data: { name: 'Mock Cube' } }));
  await context.route(/\/Cube\/MenuTree/, (route) => fulfillJson(route, { code: 0, data: [] }));
  await context.route(/\/Auth\/Info/, (route) =>
    fulfillJson(route, {
      code: 0,
      data: { id: 1, name: 'admin', displayName: '管理员', enableTenant: false, isSystemAdmin: true, permission: '' },
    }),
  );
  await context.route(/\/Notify\//, (route) => fulfillJson(route, { code: 0, data: null }));

  return state;
}

async function openAsLoggedIn(context: BrowserContext, pagePath: string) {
  await context.addCookies([{ name: 'token', value: 'mock-token', url: baseURL }]);
  const page = await context.newPage();
  await page.goto(`${baseURL}${pagePath}`);
  return page;
}

function latestTenantId(records: RequestRecord[]) {
  return records.at(-1)?.params.get('tenantId');
}

/** 所有大小写 TenantId 参数；应只剩唯一规范键 tenantId */
function tenantParamEntries(params: URLSearchParams) {
  return [...params.entries()].filter(([key]) => key.toLowerCase() === 'tenantid');
}

async function switchTenant(page: import('@playwright/test').Page, tenantId: number) {
  await page.evaluate((id) => {
    history.pushState({}, '', `/Admin/TenantUser?tenantId=${id}`);
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, tenantId);
}

test('成员入口的初次请求及筛选、重置、分页、排序、刷新都保留 tenantId', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');

  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  expect(state.meta.length).toBeGreaterThan(0);
  expect(state.meta.every((item) => item.params.get('tenantId') === '11')).toBe(true);
  expect(state.chart.length).toBeGreaterThan(0);
  expect(state.chart.every((item) => item.params.get('tenantId') === '11')).toBe(true);
  expect(state.list.length).toBeGreaterThan(0);
  expect(state.list.every((item) => item.params.get('tenantId') === '11')).toBe(true);

  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.list.at(-1)?.params.get('q')).toBe('alice');
  expect(latestTenantId(state.list)).toBe('11');

  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect.poll(() => state.list.at(-1)?.params.has('q')).toBe(false);
  expect(latestTenantId(state.list)).toBe('11');

  await page.locator('.t-pagination__btn-next').click();
  await expect.poll(() => state.list.at(-1)?.params.get('pageIndex')).toBe('2');
  expect(latestTenantId(state.list)).toBe('11');

  await page
    .locator('.t-table thead th')
    .filter({ hasText: '用户' })
    .first()
    .locator('.t-table__sort-icon')
    .first()
    .click();
  await expect.poll(() => state.list.at(-1)?.params.get('sort')).toBe('UserName');
  expect(latestTenantId(state.list)).toBe('11');

  const beforeRefresh = state.list.length;
  await page.getByRole('button', { name: '刷新', exact: true }).click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforeRefresh);
  expect(latestTenantId(state.list)).toBe('11');
});

test('同路由切换 tenantId 会刷新，迟到的旧租户响应不会覆盖新租户', async ({ context }) => {
  let releaseInitial!: () => void;
  const initialGate = new Promise<void>((resolve) => (releaseInitial = resolve));
  const state = await installMocks(context, {
    waitList: (params) => (params.get('tenantId') === '11' ? initialGate : undefined),
  });
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');

  await expect.poll(() => state.list.some((item) => item.params.get('tenantId') === '11')).toBe(true);
  await page.evaluate(() => {
    (window as any).__tenantSwitchMarker = 'alive';
    history.pushState({}, '', '/Admin/TenantUser?tenantId=22');
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  });

  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();
  expect(latestTenantId(state.list)).toBe('22');

  releaseInitial();
  await page.waitForTimeout(500);

  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' })).toHaveCount(0);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();
  expect(await page.evaluate(() => (window as any).__tenantSwitchMarker)).toBe('alive');
});

test('缺少 tenantId 时展示后端守卫错误，不伪造 tenantId 或在前端拦截请求', async ({ context }) => {
  const state = await installMocks(context, {
    listError: () => ({ code: 500, message: 'Open tenant members from the tenant page.' }),
  });
  const page = await openAsLoggedIn(context, '/Admin/TenantUser');

  const alert = page.locator('.t-alert').filter({ hasText: 'Open tenant members from the tenant page.' }).first();
  await expect(alert).toBeVisible();
  expect(state.list.length).toBeGreaterThan(0);
  expect(state.list.every((item) => item.params.has('tenantId'))).toBe(false);

  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect(page.getByRole('button', { name: '删除全部', exact: true })).toBeDisabled();
  expect(state.remove).toEqual([]);
});
test('危险确认打开后切租户会关闭，确认执行前不许发删除请求', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  await page.getByPlaceholder('请输入关键字').fill('alice');
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.list.at(-1)?.params.get('q')).toBe('alice');

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  await expect(page.locator('.t-dialog:visible').filter({ hasText: '按条件删除全部' })).toBeVisible();

  await switchTenant(page, 22);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await page.waitForTimeout(300);

  expect(state.remove).toEqual([]);
  expect(latestTenantId(state.list)).toBe('22');
});

test('在途编辑详情切换租户后不回填、不重新打开旧弹窗', async ({ context }) => {
  let releaseDetail!: () => void;
  const detailGate = new Promise<void>((resolve) => (releaseDetail = resolve));
  const state = await installMocks(context, {
    waitDetail: () => detailGate,
  });
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  await page.locator('.t-table tbody tr').first().getByText('编辑', { exact: true }).click();
  await expect(page.locator('.t-dialog:visible')).toBeVisible();
  await expect.poll(() => state.detail.length).toBeGreaterThan(0);
  expect(latestTenantId(state.detail)).toBe('11');

  await switchTenant(page, 22);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);

  releaseDetail();
  await page.waitForTimeout(500);
  await expect(page.locator('.t-dialog:visible')).toHaveCount(0);
  await expect(page.getByText('OLD_DETAIL')).toHaveCount(0);
  expect(latestTenantId(state.list)).toBe('22');
});

test('首屏元数据在途时切租户，旧请求失效并按新租户重新加载', async ({ context }) => {
  let releaseMeta!: () => void;
  const metaGate = new Promise<void>((resolve) => (releaseMeta = resolve));
  const state = await installMocks(context, {
    waitMeta: (params) => (params.get('tenantId') === '11' ? metaGate : undefined),
  });
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');

  await expect.poll(() => state.meta.some((item) => item.params.get('tenantId') === '11')).toBe(true);
  await switchTenant(page, 22);

  await expect.poll(() => state.meta.some((item) => item.params.get('tenantId') === '22')).toBe(true);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();

  releaseMeta();
  await page.waitForTimeout(500);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' })).toHaveCount(0);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-22' }).first()).toBeVisible();
  expect(state.list.every((item) => item.params.get('tenantId') === '22')).toBe(true);
});

test('取消排序清除 sort/desc，后续列表与导出参数不再携带旧排序', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  const sortIcon = page
    .locator('.t-table thead th')
    .filter({ hasText: '用户' })
    .first()
    .locator('.t-table__sort-icon')
    .first();
  await sortIcon.click();
  await expect.poll(() => state.list.at(-1)?.params.get('sort')).toBe('UserName');
  expect(state.list.at(-1)?.params.get('desc')).toBe('false');

  const beforeCancel = state.list.length;
  await sortIcon.click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforeCancel);
  expect(state.list.at(-1)?.params.has('sort')).toBe(false);
  expect(state.list.at(-1)?.params.has('desc')).toBe(false);
  expect(latestTenantId(state.list)).toBe('11');

  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByText('导出 CSV', { exact: true }).click();
  await expect.poll(() => state.export.length).toBeGreaterThan(0);
  const exported = state.export.at(-1)!.params;
  expect(exported.get('format')).toBe('Csv');
  expect(exported.get('tenantId')).toBe('11');
  expect(exported.has('sort')).toBe(false);
  expect(exported.has('desc')).toBe(false);
});
test('排序后翻页保留排序，分页统计与当前页展示正确', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  const sortIcon = page
    .locator('.t-table thead th')
    .filter({ hasText: '用户' })
    .first()
    .locator('.t-table__sort-icon')
    .first();
  await sortIcon.click();
  await expect.poll(() => state.list.at(-1)?.params.get('sort')).toBe('UserName');

  const beforePage = state.list.length;
  await page.locator('.t-pagination__btn-next').click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforePage);
  const latest = state.list.at(-1)!.params;
  expect(latest.get('pageIndex')).toBe('2');
  expect(latest.get('sort')).toBe('UserName');
  expect(latest.get('desc')).toBe('false');

  await expect(page.getByText(/共 100 条数据/)).toBeVisible();
  await expect(page.locator('.t-pagination__number.t-is-current')).toHaveText('2');
});

test('批量操作 A→B→A 后首项在途返回，不得继续剩余请求', async ({ context }) => {
  let releaseUpdate!: () => void;
  const updateGate = new Promise<void>((resolve) => (releaseUpdate = resolve));
  const state = await installMocks(context, {
    waitUpdate: (_params, index) => (index === 0 ? updateGate : undefined),
  });
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=11');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-11' }).first()).toBeVisible();

  const boxes = page.locator('.t-table tbody .t-checkbox');
  await boxes.nth(0).click();
  await boxes.nth(1).click();
  await expect(page.getByText(/已选 2 项/)).toBeVisible();

  await page.getByRole('button', { name: '批量启用', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '批量启用' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => state.update.length).toBe(1);
  expect(state.update[0].params.get('tenantId')).toBe('11');

  await switchTenant(page, 22);
  await expect.poll(() => state.list.at(-1)?.params.get('tenantId')).toBe('22');
  await switchTenant(page, 11);
  await expect.poll(() => state.list.at(-1)?.params.get('tenantId')).toBe('11');

  releaseUpdate();
  await page.waitForTimeout(400);
  expect(state.update).toHaveLength(1);
});
test('普通实体页 URL tenantId 不覆盖 TenantId 筛选，列表/导出/删除保持原参数', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/Demo?tenantId=5');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'demo-9' }).first()).toBeVisible();

  await page.getByPlaceholder('请输入租户').fill('9');
  const beforeSearch = state.demoList.length;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.demoList.length).toBeGreaterThan(beforeSearch);
  const listed = state.demoList.at(-1)!.params;
  expect(listed.get('TenantId')).toBe('9');
  expect(listed.get('tenantId')).toBeNull();
  expect(tenantParamEntries(listed)).toEqual([['TenantId', '9']]);

  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByText('导出 CSV', { exact: true }).click();
  await expect.poll(() => state.demoExport.length).toBeGreaterThan(0);
  const exported = state.demoExport.at(-1)!.params;
  expect(exported.get('TenantId')).toBe('9');
  expect(exported.get('tenantId')).toBeNull();
  expect(tenantParamEntries(exported)).toEqual([['TenantId', '9']]);

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '按条件删除全部' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('请输入「删除全部」确认').fill('删除全部');
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => state.demoRemove.length).toBe(1);
  const removed = state.demoRemove.at(-1)!.params;
  expect(removed.get('TenantId')).toBe('9');
  expect(removed.get('tenantId')).toBeNull();
  expect(tenantParamEntries(removed)).toEqual([['TenantId', '9']]);
});

test('普通实体页同路由 URL tenantId 变化不清空筛选，也不丢弃在途列表', async ({ context }) => {
  let releaseList!: () => void;
  const listGate = new Promise<void>((resolve) => (releaseList = resolve));
  const state = await installMocks(context, {
    waitDemoList: (params) => (params.get('TenantId') === '9' ? listGate : undefined),
  });
  const page = await openAsLoggedIn(context, '/Admin/Demo?tenantId=5');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'demo-9' }).first()).toBeVisible();

  await page.getByPlaceholder('请输入租户').fill('9');
  const beforeSearch = state.demoList.length;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.demoList.length).toBeGreaterThan(beforeSearch);
  const controlled = () => state.demoList.filter((item) => item.params.get('TenantId') === '9');
  expect(controlled()).toHaveLength(1);

  const confirmedPath = await page.evaluate(async () => {
    const app = (document.querySelector('#app') as any)?.__vue_app__;
    const router = app?.config?.globalProperties?.$router;
    if (!router) throw new Error('router unavailable');
    await router.push('/Admin/Demo?tenantId=6');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return router.currentRoute.value.fullPath as string;
  });
  expect(confirmedPath).toBe('/Admin/Demo?tenantId=6');
  await expect(page.getByPlaceholder('请输入租户')).toHaveValue('9');
  expect(controlled()).toHaveLength(1);
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'demo-filtered-9-1' })).toHaveCount(0);

  releaseList();
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'demo-filtered-9-1' }).first()).toBeVisible();
  expect(controlled()).toHaveLength(1);
  const listed = controlled()[0]!.params;
  expect(listed.get('TenantId')).toBe('9');
  expect(listed.get('tenantId')).toBeNull();
  expect(tenantParamEntries(listed)).toEqual([['TenantId', '9']]);
});

test('混合大小写成员路径仍执行租户作用域与带冲突 TenantId 的实际请求清洗', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/tenantuser?tenantId=5');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-5' }).first()).toBeVisible();

  expect(state.meta.every((item) => item.params.get('tenantId') === '5')).toBe(true);
  expect(tenantParamEntries(state.list.at(-1)!.params)).toEqual([['tenantId', '5']]);

  await page.getByPlaceholder('请输入租户').fill('9');
  await page.getByPlaceholder('请输入关键字').fill('alice');
  const beforeSearch = state.list.length;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforeSearch);
  expect(tenantParamEntries(state.list.at(-1)!.params)).toEqual([['tenantId', '5']]);

  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByText('导出 CSV', { exact: true }).click();
  await expect.poll(() => state.export.length).toBeGreaterThan(0);
  expect(tenantParamEntries(state.export.at(-1)!.params)).toEqual([['tenantId', '5']]);

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '按条件删除全部' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('请输入「删除全部」确认').fill('删除全部');
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => state.remove.length).toBeGreaterThan(0);
  expect(tenantParamEntries(state.remove.at(-1)!.params)).toEqual([['tenantId', '5']]);
});

test('冲突 TenantId 搜索在列表、导出、删除请求中只保留唯一路由 tenantId', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-5' }).first()).toBeVisible();

  await page.getByPlaceholder('请输入租户').fill('9');
  await page.getByPlaceholder('请输入关键字').fill('alice');
  const beforeSearch = state.list.length;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforeSearch);
  expect(tenantParamEntries(state.list.at(-1)!.params)).toEqual([['tenantId', '5']]);

  await page.getByRole('button', { name: '导出', exact: true }).click();
  await page.getByText('导出 CSV', { exact: true }).click();
  await expect.poll(() => state.export.length).toBeGreaterThan(0);
  expect(tenantParamEntries(state.export.at(-1)!.params)).toEqual([['tenantId', '5']]);

  await page.getByRole('button', { name: '删除全部', exact: true }).click();
  const dialog = page.locator('.t-dialog:visible').filter({ hasText: '按条件删除全部' });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder('请输入「删除全部」确认').fill('删除全部');
  await dialog.getByRole('button', { name: '确定', exact: true }).click();
  await expect.poll(() => state.remove.length).toBeGreaterThan(0);
  expect(tenantParamEntries(state.remove.at(-1)!.params)).toEqual([['tenantId', '5']]);
});

test('只有租户条件时不构成业务筛选，删除全部保持禁用', async ({ context }) => {
  const state = await installMocks(context);
  const page = await openAsLoggedIn(context, '/Admin/TenantUser?tenantId=5');
  await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-5' }).first()).toBeVisible();

  await page.getByPlaceholder('请输入租户').fill('9');
  const beforeSearch = state.list.length;
  await page.getByRole('button', { name: '查询', exact: true }).click();
  await expect.poll(() => state.list.length).toBeGreaterThan(beforeSearch);

  const deleteAll = page.getByRole('button', { name: '删除全部', exact: true });
  await expect(deleteAll).toBeDisabled();
  expect(state.remove).toEqual([]);
});
