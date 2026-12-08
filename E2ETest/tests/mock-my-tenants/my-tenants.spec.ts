import { expect, test, type BrowserContext, type Page, type Request, type Route } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseMockBaseUrl, rejectOutputArgs, resolveFreshOutputDir } from './mock-env.mjs';

/**
 * SPA-12“我的租户”与菜单 searchable=false 搜索排除的隔离 mock 浏览器验证。
 *
 * 不启动后端、不访问数据库：静态服务只托管已构建产物，所有 /api、/Cube、/Auth、/Notify 接口由
 * Playwright 路由拦截。mock 按后端真实契约工作：租户解析优先级 X-Tenant > X-Tenant-Id > 查询参数 > Cookie，
 * 当前租户只由 HttpOnly Cookie 决定，SwitchTenant 的 tenantId 只从查询字符串读取。
 */

const TENANT_COOKIE = 'TenantId-Mock';
const STORED_TENANT_KEY = 'cube.tdesign.tenant';
const INVALID_TENANT_MESSAGE = '租户不存在或已禁用';
/** 对应后端 L.T("User [{0}] is not allowed to access the data of the current tenant. Switch tenant and try again.") */
const FORBIDDEN_TENANT_MESSAGE = '用户 [admin] 不允许访问当前租户的数据，请切换租户后重试';

interface TenantDef {
  id: number;
  code: string;
  name: string;
  enable: boolean;
}

interface MemberDef {
  tenantId: number;
  enable: boolean;
  roleNames?: string;
  joinTime?: string;
}

type Fault =
  | { kind: 'http'; status: number; body: unknown }
  | { kind: 'raw'; status: number; contentType?: string; body?: string }
  | { kind: 'abort' };

interface Scenario {
  enableTenant?: boolean;
  isSystemAdmin?: boolean;
  /** 登录时写入的 HttpOnly 租户 Cookie；未设置则不写 */
  initialTenantId?: number;
  tenants: TenantDef[];
  members: MemberDef[];
  menus?: unknown[];
  listFault?: Fault;
  switchFault?: Fault;
  /** 切换请求返回前等待；用于受控放行并发用例 */
  switchGate?: Promise<void>;
  /** 租户列表响应前等待；用于验证加载态 */
  listGate?: Promise<void>;
  /** /Auth/Info 响应前等待；用于模拟直达页面时用户信息尚未写入 */
  infoGate?: Promise<void>;
}

interface Recorded {
  method: string;
  url: URL;
  postData: string | null;
  headers: Record<string, string>;
}

interface MockState {
  scenario: Scenario;
  tenantsRequests: Recorded[];
  switchRequests: Recorded[];
}

function json(route: Route, body: unknown, status = 200, headers: Record<string, string> = {}) {
  return route.fulfill({ status, contentType: 'application/json; charset=utf-8', headers, body: JSON.stringify(body) });
}

function applyFault(route: Route, fault: Fault) {
  if (fault.kind === 'abort') return route.abort('failed');
  if (fault.kind === 'raw') return route.fulfill({ status: fault.status, contentType: fault.contentType, body: fault.body ?? '' });
  return json(route, fault.body, fault.status);
}

async function record(request: Request): Promise<Recorded> {
  return { method: request.method(), url: new URL(request.url()), postData: request.postData(), headers: await request.allHeaders() };
}

type Resolution = { ok: true; id: number } | { ok: false };

function validTenantId(scenario: Scenario, id: number): boolean {
  return id === 0 || scenario.tenants.some((item) => item.id === id && item.enable);
}

/**
 * 按后端 GetTenantId 的优先级解析租户：X-Tenant（编码）> X-Tenant-Id > 查询参数 tenantId > Cookie TenantId-{系统名}。
 * 取第一个非空来源；该来源无效（不存在/已禁用）即无效，不会回落到后面的来源。无任何来源时管理员视为管理后台。
 */
function resolveTenant(scenario: Scenario, headers: Record<string, string>, url: URL): Resolution {
  const code = (headers['x-tenant'] ?? '').trim();
  if (code) {
    const tenant = scenario.tenants.find((item) => item.code === code);
    return tenant?.enable ? { ok: true, id: tenant.id } : { ok: false };
  }
  const fromId = (value: string) => {
    const id = Number(value);
    return Number.isInteger(id) && id >= 0 && validTenantId(scenario, id) ? ({ ok: true, id } as const) : ({ ok: false } as const);
  };
  if (headers['x-tenant-id']) return fromId(headers['x-tenant-id']);
  const query = url.searchParams.get('tenantId');
  if (query) return fromId(query);
  const cookie = new RegExp(`(?:^|;\\s*)${TENANT_COOKIE}=([^;]*)`).exec(headers.cookie ?? '');
  if (cookie?.[1]) return fromId(cookie[1]);
  return { ok: true, id: 0 };
}

/** 与后端 TenantMembershipHelper.GetMemberships 一致：全部成员关系，canSwitch = 租户启用 && (系统管理员 || 成员启用) */
function memberships(scenario: Scenario, current: number) {
  const isAdmin = scenario.isSystemAdmin === true;
  return scenario.members
    .map((member) => {
      const tenant = scenario.tenants.find((item) => item.id === member.tenantId);
      if (!tenant) return null;
      return {
        tenantId: tenant.id,
        code: tenant.code,
        name: tenant.name,
        enable: member.enable,
        tenantEnable: tenant.enable,
        roleNames: member.roleNames ?? '成员',
        joinTime: member.joinTime ?? '2026-03-01T08:00:00',
        isCurrent: tenant.id === current,
        canSwitch: tenant.enable && (isAdmin || member.enable),
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

/**
 * 认证层 ValidateTenant 的成员校验（TenantAccessPolicy.IsMember）：管理员豁免；普通用户不能进管理后台（0），
 * 且须是目标租户的启用成员。租户本身不存在/已禁用在此之前已由 DataScopeMiddleware 以 400 拦截。
 */
function notMember(scenario: Scenario, tenantId: number): boolean {
  if (scenario.isSystemAdmin === true) return false;
  if (tenantId <= 0) return true;
  return !scenario.members.some((item) => item.tenantId === tenantId && item.enable);
}

const tenantUserMeta = {
  entity: { name: 'TenantUser', displayName: '租户成员', primaryKey: 'Id' },
  list: [
    { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true },
    { name: 'UserName', typeName: 'String', displayName: '用户' },
  ],
  search: [{ name: 'q', typeName: 'String', kind: 'keyword', displayName: '关键字' }],
  addForm: [],
  editForm: [],
  detail: [],
  setting: { enableNavbar: true },
};

async function installMock(context: BrowserContext, scenario: Scenario): Promise<MockState> {
  const state: MockState = { scenario, tenantsRequests: [], switchRequests: [] };

  await context.route(/\/(?:api|Cube|Auth|Notify)\//, async (route) => {
    const request = route.request();
    // 页面导航（如 /Cube/xxx 的 SPA 路由）交给静态服务
    if (request.resourceType() === 'document') return route.fallback();

    const url = new URL(request.url());
    const path = url.pathname;
    const lower = path.toLowerCase();

    if (path === '/Auth/Tenants' || path === '/Auth/SwitchTenant' || path === '/Auth/Info') {
      const rec = await record(request);
      if (path === '/Auth/Tenants') state.tenantsRequests.push(rec);
      if (path === '/Auth/SwitchTenant') state.switchRequests.push(rec);
      const fault = path === '/Auth/Tenants' ? scenario.listFault : path === '/Auth/SwitchTenant' ? scenario.switchFault : undefined;
      if (fault) {
        if (path === '/Auth/SwitchTenant') await scenario.switchGate;
        return applyFault(route, fault);
      }

      const enabled = scenario.enableTenant !== false;
      // 与 DataScopeMiddleware 一致：显式提供的租户标识无效（不存在/已禁用）时统一返回 400
      const resolution = enabled ? resolveTenant(scenario, rec.headers, url) : ({ ok: true, id: 0 } as const);
      if (!resolution.ok) return json(route, { code: -1, message: INVALID_TENANT_MESSAGE }, 400);
      const current = resolution.id;

      if (path === '/Auth/Tenants') {
        await scenario.listGate;
        if (!enabled) {
          return json(route, { code: 0, data: { enableTenant: false, currentTenantId: 0, tenantMode: 0, isSystemAdmin: scenario.isSystemAdmin === true, items: [] } });
        }
        return json(route, {
          code: 0,
          data: {
            enableTenant: true,
            currentTenantId: current,
            tenantMode: current === 0 ? 1 : 2,
            isSystemAdmin: scenario.isSystemAdmin === true,
            items: memberships(scenario, current),
          },
        });
      }

      if (path === '/Auth/SwitchTenant') {
        await scenario.switchGate;
        // 与后端简单参数绑定一致：只认查询字符串，缺失按默认值 0
        const tenantId = Number(url.searchParams.get('tenantId') ?? 0);
        // 成员校验失败（非成员、成员关系已停用、普通用户进管理后台）：EntityAuthorizeAttribute.HandleUnauthorizedRequest 返回 403
        if (notMember(scenario, tenantId)) return json(route, { code: 403, message: FORBIDDEN_TENANT_MESSAGE }, 403);
        return json(route, { code: 0, message: '切换成功', data: true }, 200, {
          'Set-Cookie': `${TENANT_COOKIE}=${tenantId}; Path=/; HttpOnly; SameSite=Lax`,
        });
      }

      const tenant = scenario.tenants.find((item) => item.id === current);
      await scenario.infoGate;
      return json(route, {
        code: 0,
        data: {
          id: 1,
          name: 'admin',
          displayName: '管理员',
          roleName: scenario.isSystemAdmin ? '管理员' : '普通用户',
          enableTenant: enabled,
          isSystemAdmin: scenario.isSystemAdmin === true,
          tenantId: enabled ? current : 0,
          tenantCode: enabled ? tenant?.code : undefined,
          tenantName: enabled ? tenant?.name : undefined,
          // GetSwitchable：只下发 canSwitch 的租户
          tenants: enabled
            ? memberships(scenario, current)
                .filter((item) => item.canSwitch)
                .map((item) => ({ id: item.tenantId, code: item.code, name: item.name }))
            : [],
          permission: '',
        },
      });
    }

    if (lower === '/cube/menutree') return json(route, { code: 0, data: scenario.menus ?? [] });
    if (lower === '/cube/site') return json(route, { code: 0, data: { name: 'Mock Cube' } });
    if (lower === '/api/admin/tenantuser/meta') return json(route, { code: 0, data: tenantUserMeta });
    if (lower === '/api/admin/tenantuser/charts') return json(route, { code: 0, data: [] });
    if (lower === '/api/admin/tenantuser') {
      return json(route, { code: 0, data: [{ Id: 1, UserName: 'member-1' }], page: { pageIndex: 1, pageSize: 20, totalCount: 1 } });
    }
    return json(route, { code: 0, data: null });
  });

  scenarios.set(context, scenario);
  return state;
}

const scenarios = new WeakMap<BrowserContext, Scenario>();

/**
 * 以登录态打开页面：写入令牌 Cookie 与登录时下发的 HttpOnly 租户 Cookie，
 * 并把界面语言偏好设为 zh-TW（仍是中文界面），用于断言 Accept-Language 由页面请求层附加而不是浏览器默认值。
 */
async function open(context: BrowserContext, baseURL: string, pagePath: string, lang = 'zh-TW'): Promise<Page> {
  const initial = scenarios.get(context)?.initialTenantId;
  await context.addCookies([
    { name: 'token', value: 'mock-token', url: baseURL },
    ...(initial === undefined ? [] : [{ name: TENANT_COOKIE, value: String(initial), url: baseURL, httpOnly: true }]),
  ]);
  await context.addInitScript((value) => localStorage.setItem('cube.tdesign.lang', value), lang);
  const page = await context.newPage();
  await page.goto(`${baseURL}${pagePath}`);
  return page;
}

/** 请求必须带令牌，并由页面请求层附加界面语言（浏览器默认是 zh-CN） */
function expectAuthHeaders(rec: Recorded) {
  expect(rec.headers.authorization).toBe('mock-token');
  expect(rec.headers['accept-language']).toBe('zh-TW');
}

/** 13 个租户的基础数据：1..13，名称 Tenant-01..Tenant-13，编码 t01..t13（第 1 个编码 acme） */
function makeTenants(count: number, overrides: Record<number, Partial<TenantDef>> = {}): TenantDef[] {
  return Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    const pad = String(id).padStart(2, '0');
    return { id, code: id === 1 ? 'acme' : `t${pad}`, name: `Tenant-${pad}`, enable: true, ...overrides[id] };
  });
}

const allMembers = (count: number, overrides: Record<number, Partial<MemberDef>> = {}): MemberDef[] =>
  Array.from({ length: count }, (_, index) => ({ tenantId: index + 1, enable: true, ...overrides[index + 1] }));

const NO_TOAST = '.t-message';

/**
 * 等页面此前发出的请求都已被浏览器发出：再发一个哨兵请求并等它出现，
 * 浏览器按发出顺序上报请求，哨兵出现时之前的请求必定已经被计入，不依赖固定等待。
 */
async function settleRequests(page: Page) {
  const sentinel = page.waitForRequest((request) => request.url().includes('/__settle'));
  await page.evaluate(() => fetch('/__settle').catch(() => undefined));
  await sentinel;
}

/** 页面实际发出的 SwitchTenant 请求计数（浏览器层，早于路由处理，用于证明“根本没有发出第二次”） */
function countSwitchRequests(page: Page) {
  const seen = { count: 0 };
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/Auth/SwitchTenant') seen.count++;
  });
  return seen;
}

test.describe('环境校验', () => {
  test('E2E_MOCK_BASE_URL 仅接受 localhost/127.0.0.1 的 origin，拒绝凭据、路径（含 /app/..）、查询与片段', () => {
    expect(parseMockBaseUrl('http://127.0.0.1:5187').origin).toBe('http://127.0.0.1:5187');
    expect(parseMockBaseUrl('http://localhost:5187/').hostname).toBe('localhost');
    expect(parseMockBaseUrl('HTTP://LOCALHOST:65535').origin).toBe('http://localhost:65535');
    for (const bad of [
      '',
      ' ',
      ' http://127.0.0.1:5187',
      'http://127.0.0.1:5187 ',
      'https://127.0.0.1:5187',
      'ftp://127.0.0.1:5187',
      'http://example.com:5187',
      'http://127.0.0.2:5187',
      'http://localhost.evil.com:5187',
      'http://127.0.0.1.evil.com:5187',
      'http://[::1]:5187',
      'http://user:pass@127.0.0.1:5187',
      'http://user@localhost:5187',
      'http://:@localhost:5187',
      'http://127.0.0.1@evil.com:5187',
      'http://127.0.0.1',
      'http://127.0.0.1:',
      'http://127.0.0.1:0',
      'http://127.0.0.1:65536',
      'http://127.0.0.1:5187/app',
      'http://127.0.0.1:5187/app/..',
      'http://127.0.0.1:5187/..',
      'http://127.0.0.1:5187/./',
      'http://127.0.0.1:5187//',
      'http://127.0.0.1:5187?x=1',
      'http://127.0.0.1:5187/?x=1',
      'http://127.0.0.1:5187#hash',
      'http://127.0.0.1:5187/#hash',
      'not a url',
    ]) {
      expect(() => parseMockBaseUrl(bad), JSON.stringify(bad)).toThrow();
    }
    expect(() => parseMockBaseUrl(undefined)).toThrow();
  });

  test('输出目录必须是临时目录下尚不存在的新路径：已存在、相对路径、越界与逃逸链接都被拒绝', () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-env-'));
    const tmpRoot = path.join(scratch, 'tmp');
    const other = path.join(scratch, 'other');
    fs.mkdirSync(tmpRoot);
    fs.mkdirSync(other);
    const link = path.join(tmpRoot, 'escape');
    try {
      const fresh = path.join(tmpRoot, 'out', 'nested');
      expect(resolveFreshOutputDir(fresh, tmpRoot)).toBe(path.join(fs.realpathSync.native(tmpRoot), 'out', 'nested'));
      expect(fs.existsSync(path.join(tmpRoot, 'out'))).toBe(false);

      fs.mkdirSync(path.join(tmpRoot, 'exists'));
      fs.writeFileSync(path.join(tmpRoot, 'file.txt'), 'x');
      expect(() => resolveFreshOutputDir(path.join(tmpRoot, 'exists'), tmpRoot)).toThrow(/已存在/);
      expect(() => resolveFreshOutputDir(path.join(tmpRoot, 'file.txt'), tmpRoot)).toThrow(/已存在/);
      expect(() => resolveFreshOutputDir(tmpRoot, tmpRoot)).toThrow();
      expect(() => resolveFreshOutputDir('', tmpRoot)).toThrow();
      expect(() => resolveFreshOutputDir(undefined, tmpRoot)).toThrow();
      expect(() => resolveFreshOutputDir(path.join('relative', 'out'), tmpRoot)).toThrow(/绝对路径/);

      // 临时目录之外（兄弟目录、.. 越界）
      expect(() => resolveFreshOutputDir(path.join(other, 'out'), tmpRoot)).toThrow(/临时目录/);
      expect(() => resolveFreshOutputDir(path.join(tmpRoot, '..', 'other', 'out'), tmpRoot)).toThrow(/临时目录/);
      expect(() => resolveFreshOutputDir(path.join(scratch, 'sibling-new'), tmpRoot)).toThrow(/临时目录/);

      // 临时目录内的链接/junction 指向外部：realpath 后越界，必须拒绝
      fs.symlinkSync(other, link, 'junction');
      expect(() => resolveFreshOutputDir(path.join(link, 'out'), tmpRoot)).toThrow(/临时目录/);
    } finally {
      // 先单独移除链接（只删链接本身），再删除临时目录
      if (fs.existsSync(link)) fs.rmdirSync(link);
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  test('命令行 --output 一律拒绝（含 --output=xxx），其他参数放行', () => {
    expect(() => rejectOutputArgs(['node', 'cli.js', 'test', '-c', 'x.ts', '--output', 'C:\\x'])).toThrow(/--output/);
    expect(() => rejectOutputArgs(['node', 'cli.js', 'test', '--output=C:\\x'])).toThrow(/--output/);
    expect(() => rejectOutputArgs(['node', 'cli.js', 'test', '-c', 'x.ts', '--reporter=line', '-g', 'abc'])).not.toThrow();
  });
});

test.describe('我的租户页面', () => {
  test('超过 10 条的成员关系全部可见，展示角色、状态、加入时间、停用原因，切换入口以后端 canSwitch 为准', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      initialTenantId: 1,
      tenants: makeTenants(13, { 12: { enable: false } }),
      members: allMembers(13, { 13: { enable: false }, 2: { roleNames: '审计员', joinTime: '2026-02-03T04:05:06' } }),
    });
    const page = await open(context, baseURL!, '/account/tenants');

    const rows = page.locator('[data-testid="tenants-table"] tbody tr');
    await expect(rows).toHaveCount(13);
    await expect(page.locator('.t-pagination')).toHaveCount(0);
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-01');
    await expect(rows.nth(0)).toContainText('当前租户');

    // 13 条 - 当前租户 - 租户停用 - 成员停用 = 10 个可切换入口
    await expect(page.locator('[data-testid^="switch-tenant-"]')).toHaveCount(10);
    await expect(page.getByTestId('switch-tenant-13')).toHaveCount(0);
    await expect(page.getByTestId('switch-tenant-12')).toHaveCount(0);
    await expect(page.getByTestId('switch-tenant-1')).toHaveCount(0);
    await expect(page.getByTestId('tenant-return-admin')).toHaveCount(0);

    const row2 = rows.filter({ hasText: 'Tenant-02' });
    await expect(row2).toContainText('审计员');
    await expect(row2).toContainText('2026-02-03 04:05:06');
    await expect(row2.getByTestId('tenant-status')).toHaveText('已启用');
    const row12 = rows.filter({ hasText: 'Tenant-12' });
    await expect(row12.getByTestId('tenant-status')).toHaveText('租户已停用');
    await expect(row12).toContainText('不可切换');
    const row13 = rows.filter({ hasText: 'Tenant-13' });
    await expect(row13.getByTestId('tenant-status')).toHaveText('成员关系已停用');
    await expect(row13).toContainText('不可切换');
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
    expect(state.tenantsRequests.length).toBeGreaterThan(0);
  });

  test('切换到非零租户：POST 查询参数、无请求体、不带旧租户头，成功后清除本地旧租户并由新 Cookie 决定当前租户', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      initialTenantId: 2,
      tenants: makeTenants(4),
      members: allMembers(4),
    });
    const page = await open(context, baseURL!, '/account/tenants');
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-02');
    expectAuthHeaders(state.tenantsRequests[0]);

    // 模拟登录时保存的旧租户编码（acme = Tenant-01）：X-Tenant 优先于 Cookie，列表读取沿用既有行为带上它；
    // 切换请求必须清空旧头，否则新 Cookie 永远被旧头盖住
    await page.evaluate((key) => localStorage.setItem(key, 'acme'), STORED_TENANT_KEY);
    const beforeRefresh = state.tenantsRequests.length;
    await page.getByTestId('tenants-refresh').click();
    await expect.poll(() => state.tenantsRequests.length).toBeGreaterThan(beforeRefresh);
    expect(state.tenantsRequests.at(-1)!.headers['x-tenant']).toBe('acme');
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-01');

    await page.evaluate(() => ((window as unknown as { __marker: string }).__marker = 'before-reload'));
    const reloaded = page.waitForEvent('load');
    await page.getByTestId('switch-tenant-3').click();
    await reloaded;

    expect(state.switchRequests).toHaveLength(1);
    const sw = state.switchRequests[0];
    expect(sw.method).toBe('POST');
    expect(sw.url.pathname).toBe('/Auth/SwitchTenant');
    expect(sw.url.search).toBe('?tenantId=3');
    expect(sw.postData ?? '').toBe('');
    expect(sw.headers['x-tenant'] ?? '').toBe('');
    expect(sw.headers['x-tenant-id'] ?? '').toBe('');
    expectAuthHeaders(sw);
    // 切换请求发出时仍带着登录 Cookie（旧租户 2），新租户只能来自响应的 Set-Cookie
    expect(sw.headers.cookie).toContain(`${TENANT_COOKIE}=2`);

    // 整页刷新：内存标记丢失；本地旧租户已清除；服务端 HttpOnly Cookie 已更新且脚本不可读
    expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBeUndefined();
    expect(await page.evaluate((key) => localStorage.getItem(key), STORED_TENANT_KEY)).toBeNull();
    const cookie = (await context.cookies()).find((item) => item.name === TENANT_COOKIE);
    expect(cookie?.value).toBe('3');
    expect(cookie?.httpOnly).toBe(true);
    expect(await page.evaluate(() => document.cookie)).not.toContain(TENANT_COOKIE);

    // 旧头已清空：刷新后由新 Cookie 决定当前租户（若旧头仍在，这里会是 Tenant-01）
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-03');
    const after = state.tenantsRequests.at(-1)!;
    expect(after.headers.cookie).toContain(`${TENANT_COOKIE}=3`);
    expect(after.headers['x-tenant'] ?? '').toBe('');
    expectAuthHeaders(after);
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
  });

  test('系统管理员返回管理后台：tenantId=0 原样下发（不被真值过滤），刷新后显示位于管理后台', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      isSystemAdmin: true,
      initialTenantId: 2,
      tenants: makeTenants(3),
      members: allMembers(3),
    });
    const page = await open(context, baseURL!, '/account/tenants');
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-02');
    await expect(page.getByTestId('tenants-in-admin')).toHaveCount(0);

    const reloaded = page.waitForEvent('load');
    await page.getByTestId('tenant-return-admin').click();
    await reloaded;

    expect(state.switchRequests).toHaveLength(1);
    expect(state.switchRequests[0].method).toBe('POST');
    expect(state.switchRequests[0].url.search).toBe('?tenantId=0');
    expect(state.switchRequests[0].postData ?? '').toBe('');
    expectAuthHeaders(state.switchRequests[0]);
    expect((await context.cookies()).find((item) => item.name === TENANT_COOKIE)?.value).toBe('0');

    await expect(page.getByTestId('tenants-in-admin')).toBeVisible();
    await expect(page.getByTestId('current-tenant')).toContainText('管理后台');
    await expect(page.getByTestId('tenant-return-admin')).toHaveCount(0);
  });

  test('系统管理员即使成员关系停用，只要租户启用也可切换；租户停用仍不可切换', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      isSystemAdmin: true,
      initialTenantId: 1,
      tenants: makeTenants(4, { 4: { enable: false } }),
      members: allMembers(4, { 2: { enable: false }, 4: { enable: false } }),
    });
    const page = await open(context, baseURL!, '/account/tenants');

    const row2 = page.locator('[data-testid="tenants-table"] tbody tr').filter({ hasText: 'Tenant-02' });
    // 管理员的成员关系停用但后端 canSwitch=true：状态明确说明仍可切换，不能出现笼统“已停用”却又可点的矛盾
    await expect(row2.getByTestId('tenant-status')).toHaveText('成员关系已停用（管理员仍可切换）');
    await expect(row2).toContainText('成员关系已停用');
    await expect(page.getByTestId('switch-tenant-2')).toBeVisible();
    // 租户停用且成员关系停用 → 不可切换，状态写明两项
    const row4 = page.locator('[data-testid="tenants-table"] tbody tr').filter({ hasText: 'Tenant-04' });
    await expect(row4.getByTestId('tenant-status')).toHaveText('租户与成员关系均已停用');
    await expect(row4).toContainText('不可切换');
    await expect(page.getByTestId('switch-tenant-4')).toHaveCount(0);

    const reloaded = page.waitForEvent('load');
    await page.getByTestId('switch-tenant-2').click();
    await reloaded;
    expect(state.switchRequests[0].url.search).toBe('?tenantId=2');
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-02');
  });

  test('系统管理员位于本人非成员的租户时，当前租户名取 /Auth/Info 的 tenantName', async ({ context, baseURL }) => {
    await installMock(context, {
      isSystemAdmin: true,
      initialTenantId: 99,
      tenants: [...makeTenants(2), { id: 99, code: 'outsider', name: '外部租户', enable: true }],
      members: allMembers(2),
    });
    const page = await open(context, baseURL!, '/account/tenants');

    await expect(page.getByTestId('current-tenant')).toContainText('外部租户');
    await expect(page.locator('[data-testid="tenants-table"] tbody tr')).toHaveCount(2);
    await expect(page.getByTestId('tenant-return-admin')).toBeVisible();
  });

  test('未开启多租户：页内友好提示，没有表格，用户菜单与资料摘要不出现租户入口', async ({ context, baseURL }) => {
    await installMock(context, { enableTenant: false, tenants: [], members: [] });
    const page = await open(context, baseURL!, '/account/tenants');

    await expect(page.getByTestId('tenants-disabled')).toContainText('当前系统未开启多租户');
    await expect(page.getByTestId('tenants-table')).toHaveCount(0);
    await expect(page.getByTestId('tenants-error')).toHaveCount(0);

    await page.locator('.header-user').click();
    await expect(page.locator('.t-dropdown__item').filter({ hasText: '安全设置' })).toBeVisible();
    await expect(page.locator('.t-dropdown__item').filter({ hasText: '我的租户' })).toHaveCount(0);

    await page.goto(`${baseURL}/account/profile`);
    await expect(page.getByText('个人资料').first()).toBeVisible();
    await expect(page.getByTestId('profile-tenants')).toHaveCount(0);
  });

  test('用户菜单可进入我的租户', async ({ context, baseURL }) => {
    await installMock(context, { initialTenantId: 1, tenants: makeTenants(2), members: allMembers(2) });
    const page = await open(context, baseURL!, '/home');

    await page.locator('.header-user').click();
    await page.locator('.t-dropdown__item').filter({ hasText: '我的租户' }).click();
    await expect(page).toHaveURL(/\/account\/tenants$/);
    await expect(page.getByTestId('tenants-table')).toBeVisible();
  });

  test('401 保持既有全局行为：跳转登录，页内不重复提示，令牌被清除', async ({ context, baseURL }) => {
    await installMock(context, {
      initialTenantId: 1,
      tenants: makeTenants(2),
      members: allMembers(2),
      listFault: { kind: 'http', status: 401, body: { code: 401, message: '未登录' } },
    });
    const page = await open(context, baseURL!, '/account/tenants');

    await page.waitForURL(/\/login\?redirect=/);
    expect(decodeURIComponent(new URL(page.url()).searchParams.get('redirect') ?? '')).toBe('/account/tenants');

    // 令牌已被清除：再次进入受保护页面被路由守卫送回登录
    await page.goto(`${baseURL}/account/tenants`);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
  });
});

interface FaultCase {
  name: string;
  fault: Fault;
  message: string;
  /** 全局拦截器对该错误会弹出的提示；专用请求不得重复触发 */
  globalToast?: string;
}

const faultCases: FaultCase[] = [
  { name: 'HTTP 400', fault: { kind: 'http', status: 400, body: { code: 400, message: '租户不存在或已停用' } }, message: '租户不存在或已停用' },
  { name: 'HTTP 403', fault: { kind: 'http', status: 403, body: { code: 403, message: '当前用户不属于该租户' } }, message: '当前用户不属于该租户', globalToast: '没有权限执行该操作' },
  { name: 'HTTP 500', fault: { kind: 'http', status: 500, body: { code: 500, message: '服务端内部错误：数据库繁忙' } }, message: '服务端内部错误：数据库繁忙' },
  { name: 'HTTP 200 业务错误', fault: { kind: 'http', status: 200, body: { code: 500, message: '仅系统管理员可进入管理后台' } }, message: '仅系统管理员可进入管理后台' },
  { name: '网络错误', fault: { kind: 'abort' }, message: '网络连接失败，请检查网络后重试', globalToast: '网络连接失败，请检查网络后重试' },
];

test.describe('错误只在页内提示一次，不与全局拦截器重复', () => {
  for (const item of faultCases) {
    test(`加载失败（${item.name}）：页内显示真实消息，无全局弹窗，重试可恢复`, async ({ context, baseURL }) => {
      const state = await installMock(context, {
        initialTenantId: 1,
        tenants: makeTenants(3),
        members: allMembers(3),
        listFault: item.fault,
      });
      const page = await open(context, baseURL!, '/account/tenants');

      await expect(page.getByTestId('tenants-error')).toContainText(item.message);
      await expect(page.getByText(item.message, { exact: true })).toHaveCount(1);
      await expect(page.locator(NO_TOAST)).toHaveCount(0);
      await expect(page.getByTestId('tenants-table')).toHaveCount(0);
      // 不能因为失败就谎称“未开启多租户”
      await expect(page.getByTestId('tenants-disabled')).toHaveCount(0);

      state.scenario.listFault = undefined;
      await page.getByTestId('tenants-retry').click();
      await expect(page.getByTestId('tenants-table')).toBeVisible();
      await expect(page.getByTestId('tenants-error')).toHaveCount(0);
    });

    test(`切换失败（${item.name}）：页内显示真实消息，无全局弹窗，不刷新、不清除本地租户`, async ({ context, baseURL }) => {
      const state = await installMock(context, {
        initialTenantId: 1,
        tenants: makeTenants(3),
        members: allMembers(3),
        switchFault: item.fault,
      });
      const page = await open(context, baseURL!, '/account/tenants');
      await expect(page.getByTestId('switch-tenant-2')).toBeVisible();
      await page.evaluate((key) => localStorage.setItem(key, 'acme'), STORED_TENANT_KEY);
      await page.evaluate(() => ((window as unknown as { __marker: string }).__marker = 'alive'));

      await page.getByTestId('switch-tenant-2').click();

      await expect(page.getByTestId('tenants-error')).toContainText(item.message);
      await expect(page.getByText(item.message, { exact: true })).toHaveCount(1);
      await expect(page.locator(NO_TOAST)).toHaveCount(0);
      expect(state.switchRequests).toHaveLength(1);
      // 失败不刷新页面，也不清除本地租户编码
      expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBe('alive');
      expect(await page.evaluate((key) => localStorage.getItem(key), STORED_TENANT_KEY)).toBe('acme');
      await expect(page.getByTestId('tenants-table')).toBeVisible();
    });
  }
});

const incompletePayloads: Array<{ name: string; body: unknown }> = [
  { name: 'data 为空对象', body: { code: 0, data: {} } },
  { name: 'data 为 null', body: { code: 0, data: null } },
  { name: 'data 为字符串', body: { code: 0, data: 'ok' } },
  { name: '缺少 enableTenant', body: { code: 0, data: { currentTenantId: 1, items: [] } } },
  { name: 'enableTenant 不是布尔', body: { code: 0, data: { enableTenant: 'true', currentTenantId: 1, items: [] } } },
  { name: 'enableTenant=true 但缺少 items', body: { code: 0, data: { enableTenant: true, currentTenantId: 1 } } },
  { name: 'enableTenant=true 但 items 为 null', body: { code: 0, data: { enableTenant: true, currentTenantId: 1, items: null } } },
  { name: 'enableTenant=true 但 items 不是数组', body: { code: 0, data: { enableTenant: true, currentTenantId: 1, items: { a: 1 } } } },
  { name: 'enableTenant=true 但缺少 currentTenantId', body: { code: 0, data: { enableTenant: true, items: [] } } },
  { name: 'items 含无效成员关系', body: { code: 0, data: { enableTenant: true, currentTenantId: 1, items: [{ code: 'x' }] } } },
];

test.describe('残缺的 /Auth/Tenants 数据一律按加载失败处理', () => {
  for (const item of incompletePayloads) {
    test(`${item.name}：页面与摘要显示加载失败并可重试，不谎称“未开启多租户/还没有加入任何租户”`, async ({ context, baseURL }) => {
      const state = await installMock(context, {
        initialTenantId: 1,
        tenants: makeTenants(3),
        members: allMembers(3),
        listFault: { kind: 'http', status: 200, body: item.body },
      });
      const page = await open(context, baseURL!, '/account/tenants');

      await expect(page.getByTestId('tenants-error')).toContainText('加载租户失败');
      await expect(page.getByTestId('tenants-retry')).toBeVisible();
      await expect(page.getByTestId('tenants-disabled')).toHaveCount(0);
      await expect(page.getByTestId('tenants-table')).toHaveCount(0);
      await expect(page.getByText('当前系统未开启多租户')).toHaveCount(0);
      await expect(page.getByText('你还没有加入任何租户')).toHaveCount(0);
      await expect(page.locator(NO_TOAST)).toHaveCount(0);

      // 个人资料摘要同样显示失败（带重试），不隐藏也不显示空态
      await page.goto(`${baseURL}/account/profile`);
      await expect(page.getByTestId('profile-tenants-error')).toContainText('加载租户失败');
      await expect(page.getByText('你还没有加入任何租户')).toHaveCount(0);
      await expect(page.getByTestId('profile-current-tenant')).toHaveCount(0);

      state.scenario.listFault = undefined;
      await page.getByTestId('profile-tenants-retry').click();
      await expect(page.getByTestId('profile-current-tenant')).toContainText('Tenant-01');
      await expect(page.getByTestId('profile-tenants-error')).toHaveCount(0);
    });
  }
});

test.describe('个人资料摘要与顶栏租户切换器', () => {
  test('资料页摘要显示当前租户、成员标签与查看全部入口', async ({ context, baseURL }) => {
    await installMock(context, {
      initialTenantId: 2,
      tenants: makeTenants(4, { 3: { enable: false } }),
      members: allMembers(4, { 4: { enable: false } }),
    });
    const page = await open(context, baseURL!, '/account/profile');

    const summary = page.getByTestId('profile-tenants');
    await expect(summary).toBeVisible();
    await expect(page.getByTestId('profile-current-tenant')).toContainText('Tenant-02');
    const tags = page.getByTestId('profile-tenant-tags').locator('.t-tag');
    await expect(tags).toHaveCount(4);
    await expect(tags.filter({ hasText: 'Tenant-03' })).toContainText('租户已停用');
    await expect(tags.filter({ hasText: 'Tenant-04' })).toContainText('成员关系已停用');

    await page.getByTestId('profile-tenants-all').click();
    await expect(page).toHaveURL(/\/account\/tenants$/);
  });

  test('直达个人资料页：用户信息尚未写入而租户请求在途时显示摘要加载态，结果到达后展示内容', async ({ context, baseURL }) => {
    let releaseList!: () => void;
    let releaseInfo!: () => void;
    const state = await installMock(context, {
      initialTenantId: 1,
      tenants: makeTenants(2),
      members: allMembers(2),
      listGate: new Promise<void>((resolve) => (releaseList = resolve)),
      infoGate: new Promise<void>((resolve) => (releaseInfo = resolve)),
    });
    const page = await open(context, baseURL!, '/account/profile');

    // /Auth/Info 仍被挡住（用户名未写入），/Auth/Tenants 已发出但未返回：摘要不隐藏，显示加载态
    await expect.poll(() => state.tenantsRequests.length).toBe(1);
    await expect(page.locator('.header-user-name')).toHaveText('');
    await expect(page.getByTestId('profile-tenants')).toBeVisible();
    await expect(page.getByTestId('profile-tenants-loading')).toContainText('正在加载租户');
    await expect(page.getByTestId('profile-current-tenant')).toHaveCount(0);

    releaseList();
    await expect(page.getByTestId('profile-current-tenant')).toContainText('Tenant-01');
    await expect(page.getByTestId('profile-tenants-loading')).toHaveCount(0);
    releaseInfo();
    await expect(page.locator('.header-user-name')).toHaveText('管理员');
    await expect(page.getByTestId('profile-tenants')).toBeVisible();
  });

  test('明确未开启多租户才隐藏摘要：用户信息已写入 enableTenant=false 时，即使租户请求仍在途也不显示加载态', async ({ context, baseURL }) => {
    let releaseList!: () => void;
    const state = await installMock(context, {
      enableTenant: false,
      tenants: [],
      members: [],
      listGate: new Promise<void>((resolve) => (releaseList = resolve)),
    });
    const page = await open(context, baseURL!, '/account/profile');

    await expect(page.locator('.header-user-name')).toHaveText('管理员');
    await expect.poll(() => state.tenantsRequests.length).toBe(1);
    await expect(page.getByTestId('profile-tenants')).toHaveCount(0);

    releaseList();
    await settleRequests(page);
    await expect(page.getByTestId('profile-tenants')).toHaveCount(0);
  });

  test('摘要加载失败只在摘要内显示真实消息，无全局弹窗，资料表单不受影响', async ({ context, baseURL }) => {
    await installMock(context, {
      initialTenantId: 1,
      tenants: makeTenants(2),
      members: allMembers(2),
      listFault: { kind: 'http', status: 500, body: { code: 500, message: '摘要接口异常' } },
    });
    const page = await open(context, baseURL!, '/account/profile');

    await expect(page.getByTestId('profile-tenants-error')).toContainText('摘要接口异常');
    await expect(page.getByText('摘要接口异常', { exact: true })).toHaveCount(1);
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
    await expect(page.getByText('用户名').first()).toBeVisible();
  });

  test('/Auth/Info.tenants 只含可切换租户；顶栏切换器走查询参数切换', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      isSystemAdmin: true,
      initialTenantId: 1,
      tenants: makeTenants(4, { 4: { enable: false } }),
      members: allMembers(4, { 3: { enable: false } }),
    });
    const page = await open(context, baseURL!, '/home');

    await page.locator('.tenant-switch').click();
    const items = page.locator('.t-dropdown__item');
    // 系统管理员：成员停用但租户启用的 Tenant-03 可切换；租户停用的 Tenant-04 不在列表；额外有“管理后台”
    await expect(items.filter({ hasText: 'Tenant-03' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Tenant-04' })).toHaveCount(0);
    await expect(items.filter({ hasText: '管理后台' })).toHaveCount(1);

    const reloaded = page.waitForEvent('load');
    await items.filter({ hasText: 'Tenant-02' }).click();
    await reloaded;
    expect(state.switchRequests).toHaveLength(1);
    expect(state.switchRequests[0].method).toBe('POST');
    expect(state.switchRequests[0].url.search).toBe('?tenantId=2');
    expect(state.switchRequests[0].postData ?? '').toBe('');
    expect(state.switchRequests[0].headers['x-tenant'] ?? '').toBe('');
  });

  test('顶栏切换器的“管理后台”“（当前）”走界面词表：英文界面显示译文', async ({ context, baseURL }) => {
    await installMock(context, { isSystemAdmin: true, initialTenantId: 1, tenants: makeTenants(2), members: allMembers(2) });
    const page = await open(context, baseURL!, '/home', 'en-US');

    await page.locator('.tenant-switch').click();
    const items = page.locator('.t-dropdown__item');
    await expect(items.filter({ hasText: 'Admin console' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Tenant-01 (current)' })).toHaveCount(1);
    await expect(items.filter({ hasText: '管理后台' })).toHaveCount(0);
    await expect(items.filter({ hasText: '（当前）' })).toHaveCount(0);
  });

  test('顶栏切换器的“管理后台”“（当前）”中文界面保持原文', async ({ context, baseURL }) => {
    await installMock(context, { isSystemAdmin: true, initialTenantId: 1, tenants: makeTenants(2), members: allMembers(2) });
    const page = await open(context, baseURL!, '/home', 'zh-CN');

    await page.locator('.tenant-switch').click();
    const items = page.locator('.t-dropdown__item');
    await expect(items.filter({ hasText: '管理后台' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Tenant-01（当前）' })).toHaveCount(1);
  });

  test('普通用户只有当前租户（没有可切换目标）时不显示切换器；有其他可切换租户后才显示', async ({ context, baseURL }) => {
    const state = await installMock(context, {
      initialTenantId: 1,
      tenants: makeTenants(3, { 3: { enable: false } }),
      members: allMembers(3, { 2: { enable: false } }),
      switchFault: { kind: 'http', status: 400, body: { code: 400, message: '租户切换被拒绝' } },
    });
    const page = await open(context, baseURL!, '/home');

    // /Auth/Info.tenants 只含当前租户（Tenant-02 成员关系停用、Tenant-03 租户停用都被后端过滤）：没有目标，不显示
    await expect(page.locator('.header-user-name')).toHaveText('管理员');
    await expect(page.locator('.tenant-switch')).toHaveCount(0);
    expect(state.switchRequests).toHaveLength(0);

    // 后端放开 Tenant-03 后重新进入：出现可切换目标，显示切换器，只列出当前租户与 Tenant-03
    state.scenario.tenants[2].enable = true;
    await page.reload();
    await page.locator('.tenant-switch').click();
    const items = page.locator('.t-dropdown__item');
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: 'Tenant-01' })).toHaveCount(1);
    await items.filter({ hasText: 'Tenant-03' }).click();

    // 切换失败只提示一次真实消息
    await expect(page.locator(NO_TOAST).filter({ hasText: '租户切换被拒绝' })).toHaveCount(1);
    await expect(page.locator(NO_TOAST)).toHaveCount(1);
    expect(state.switchRequests).toHaveLength(1);
  });

  test('管理员在租户内即使只有一个成员租户仍显示切换器（用于返回管理后台）；位于管理后台且没有租户时不显示', async ({ context, baseURL }) => {
    await installMock(context, { isSystemAdmin: true, initialTenantId: 1, tenants: makeTenants(1), members: allMembers(1) });
    const page = await open(context, baseURL!, '/home');

    await page.locator('.tenant-switch').click();
    const items = page.locator('.t-dropdown__item');
    await expect(items).toHaveCount(2);
    await expect(items.filter({ hasText: '管理后台' })).toHaveCount(1);
    await expect(items.filter({ hasText: 'Tenant-01（当前）' })).toHaveCount(1);

    const empty = await context.browser()!.newContext({ locale: 'zh-CN', viewport: { width: 1440, height: 900 } });
    try {
      await installMock(empty, { isSystemAdmin: true, initialTenantId: 0, tenants: [], members: [] });
      const other = await open(empty, baseURL!, '/home');
      await expect(other.locator('.header-user-name')).toHaveText('管理员');
      await expect(other.locator('.tenant-switch')).toHaveCount(0);
    } finally {
      await empty.close();
    }
  });
});

test.describe('切换锁：进行中禁用全部入口并拒绝重复请求', () => {
  const setup = async (context: BrowserContext) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const state = await installMock(context, {
      isSystemAdmin: true,
      initialTenantId: 1,
      tenants: makeTenants(4),
      members: allMembers(4),
      switchGate: gate,
    });
    return { state, release };
  };

  /** 页面所有切换入口与顶栏切换器都应处于禁用（顶栏按钮处于 loading，不能再展开选项） */
  async function expectAllEntriesDisabled(page: Page) {
    await expect(page.getByTestId('switch-tenant-2')).toBeDisabled();
    await expect(page.getByTestId('switch-tenant-3')).toBeDisabled();
    await expect(page.getByTestId('switch-tenant-4')).toBeDisabled();
    await expect(page.getByTestId('tenant-return-admin')).toBeDisabled();
    await expect(page.locator('.tenant-switch')).toBeDisabled();
  }

  test('从页面发起：在途期间页面与顶栏入口全部禁用，强行再点也只有 1 次 POST，放行后只刷新一次', async ({ context, baseURL }) => {
    const { state, release } = await setup(context);
    const page = await open(context, baseURL!, '/account/tenants');
    const seen = countSwitchRequests(page);
    await expect(page.getByTestId('switch-tenant-2')).toBeVisible();

    await page.getByTestId('switch-tenant-2').click();
    await expect.poll(() => state.switchRequests.length).toBe(1);
    await expectAllEntriesDisabled(page);

    // 在途时强行重复触发：同一按钮双击、另一租户按钮、返回管理后台、顶栏切换器
    await page.getByTestId('switch-tenant-2').dblclick({ force: true });
    await page.getByTestId('switch-tenant-3').click({ force: true });
    await page.getByTestId('tenant-return-admin').click({ force: true });
    await page.locator('.tenant-switch').click({ force: true });
    // 即使强行展开顶栏切换器，所有选项也都是禁用的
    const items = page.locator('.t-dropdown__item');
    await expect(items.first()).toBeVisible();
    const total = await items.count();
    await expect(page.locator('.t-dropdown__item.t-dropdown__item--disabled')).toHaveCount(total);
    await items.filter({ hasText: 'Tenant-03' }).click({ force: true });
    // 哨兵请求出现意味着此前页面发出的请求都已被浏览器上报；此刻仍只有 1 次 POST（gate 未放行，响应仍在途）
    await settleRequests(page);
    expect(seen.count).toBe(1);
    expect(state.switchRequests).toHaveLength(1);
    expect(state.switchRequests[0].url.search).toBe('?tenantId=2');

    const reloaded = page.waitForEvent('load');
    release();
    await reloaded;
    expect(seen.count).toBe(1);
    expect(state.switchRequests).toHaveLength(1);
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-02');
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
  });

  test('从顶栏发起：在途期间页面入口同样禁用，页面强行再点不会发第二次 POST', async ({ context, baseURL }) => {
    const { state, release } = await setup(context);
    const page = await open(context, baseURL!, '/account/tenants');
    const seen = countSwitchRequests(page);
    await expect(page.getByTestId('switch-tenant-2')).toBeVisible();

    await page.locator('.tenant-switch').click();
    await page.locator('.t-dropdown__item').filter({ hasText: 'Tenant-03' }).click();
    await expect.poll(() => state.switchRequests.length).toBe(1);

    await expect(page.getByTestId('switch-tenant-2')).toBeDisabled();
    await expect(page.getByTestId('switch-tenant-4')).toBeDisabled();
    await expect(page.getByTestId('tenant-return-admin')).toBeDisabled();
    await page.getByTestId('switch-tenant-2').dblclick({ force: true });
    await page.getByTestId('tenant-return-admin').click({ force: true });
    await settleRequests(page);
    expect(seen.count).toBe(1);
    expect(state.switchRequests).toHaveLength(1);
    expect(state.switchRequests[0].url.search).toBe('?tenantId=3');

    const reloaded = page.waitForEvent('load');
    release();
    await reloaded;
    expect(seen.count).toBe(1);
    expect(state.switchRequests).toHaveLength(1);
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-03');
  });
});

interface BadSwitchCase {
  name: string;
  fault: Fault;
  /** 页内/顶栏应展示的唯一提示 */
  message: string;
}

const badSwitchCases: BadSwitchCase[] = [
  { name: 'HTTP 200 HTML（登录页）', fault: { kind: 'raw', status: 200, contentType: 'text/html; charset=utf-8', body: '<html><body>请登录</body></html>' }, message: '切换租户失败' },
  { name: 'HTTP 204 无内容', fault: { kind: 'raw', status: 204 }, message: '切换租户失败' },
  { name: 'HTTP 200 空体', fault: { kind: 'raw', status: 200, contentType: 'application/json; charset=utf-8', body: '' }, message: '切换租户失败' },
  { name: 'HTTP 200 JSON null', fault: { kind: 'raw', status: 200, contentType: 'application/json; charset=utf-8', body: 'null' }, message: '切换租户失败' },
  { name: 'code=0 但 data=false', fault: { kind: 'http', status: 200, body: { code: 0, data: false } }, message: '切换租户失败' },
  { name: 'code=0 但缺少 data', fault: { kind: 'http', status: 200, body: { code: 0, message: 'ok' } }, message: '切换租户失败' },
  { name: 'code≠0 的业务错误', fault: { kind: 'http', status: 200, body: { code: 500, message: '后端拒绝切换' } }, message: '后端拒绝切换' },
];

test.describe('切换响应必须按业务成功判断', () => {
  for (const item of badSwitchCases) {
    test(`页面（${item.name}）：按失败处理，页内只提示一次，不清旧租户编码、不刷新、不写新 Cookie，锁已释放`, async ({ context, baseURL }) => {
      const state = await installMock(context, {
        initialTenantId: 1,
        tenants: makeTenants(3),
        members: allMembers(3),
        switchFault: item.fault,
      });
      const page = await open(context, baseURL!, '/account/tenants');
      await expect(page.getByTestId('switch-tenant-2')).toBeVisible();
      await page.evaluate((key) => localStorage.setItem(key, 'acme'), STORED_TENANT_KEY);
      await page.evaluate(() => ((window as unknown as { __marker: string }).__marker = 'alive'));

      await page.getByTestId('switch-tenant-2').click();

      await expect(page.getByTestId('tenants-error')).toContainText(item.message);
      await expect(page.getByText(item.message, { exact: true })).toHaveCount(1);
      await expect(page.locator(NO_TOAST)).toHaveCount(0);
      expect(state.switchRequests).toHaveLength(1);
      expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBe('alive');
      expect(await page.evaluate((key) => localStorage.getItem(key), STORED_TENANT_KEY)).toBe('acme');
      expect((await context.cookies()).find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe('1');
      // 锁已释放：入口恢复可用，可再次尝试
      await expect(page.getByTestId('switch-tenant-2')).toBeEnabled();
      state.scenario.switchFault = undefined;
      const reloaded = page.waitForEvent('load');
      await page.getByTestId('switch-tenant-2').click();
      await reloaded;
      expect(state.switchRequests).toHaveLength(2);
      await expect(page.getByTestId('current-tenant')).toContainText('Tenant-02');
    });

    test(`顶栏（${item.name}）：按失败处理，只弹一次提示，不清旧租户编码、不刷新`, async ({ context, baseURL }) => {
      const state = await installMock(context, {
        initialTenantId: 1,
        tenants: makeTenants(3),
        members: allMembers(3),
        switchFault: item.fault,
      });
      const page = await open(context, baseURL!, '/home');
      await page.evaluate((key) => localStorage.setItem(key, 'acme'), STORED_TENANT_KEY);
      await page.evaluate(() => ((window as unknown as { __marker: string }).__marker = 'alive'));

      await page.locator('.tenant-switch').click();
      await page.locator('.t-dropdown__item').filter({ hasText: 'Tenant-02' }).click();

      await expect(page.locator(NO_TOAST).filter({ hasText: item.message })).toHaveCount(1);
      await expect(page.locator(NO_TOAST)).toHaveCount(1);
      expect(state.switchRequests).toHaveLength(1);
      expect(await page.evaluate(() => (window as unknown as { __marker?: string }).__marker)).toBe('alive');
      expect(await page.evaluate((key) => localStorage.getItem(key), STORED_TENANT_KEY)).toBe('acme');
      expect((await context.cookies()).find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe('1');
    });
  }
});

test.describe('切换目标校验（与后端一致：租户无效 400，成员校验失败 403）', () => {
  test('列表加载后目标租户被停用：点击切换返回 400“租户不存在或已禁用”，页内只提示一次，不改 Cookie', async ({ context, baseURL }) => {
    const state = await installMock(context, { initialTenantId: 1, tenants: makeTenants(3), members: allMembers(3) });
    const page = await open(context, baseURL!, '/account/tenants');
    await expect(page.getByTestId('switch-tenant-2')).toBeVisible();

    state.scenario.tenants[1].enable = false;
    await page.getByTestId('switch-tenant-2').click();

    await expect(page.getByTestId('tenants-error')).toContainText(INVALID_TENANT_MESSAGE);
    await expect(page.getByText(INVALID_TENANT_MESSAGE, { exact: true })).toHaveCount(1);
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
    expect((await context.cookies()).find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe('1');
    await expect(page.getByTestId('switch-tenant-3')).toBeEnabled();
  });

  test('非管理员的成员关系在列表加载后被停用：后端认证层返回 403（不是 400），页内只提示一次；管理员同样场景按 TenantMembershipHelper 语义放行', async ({ context, baseURL }) => {
    const normal = await installMock(context, { initialTenantId: 1, tenants: makeTenants(3), members: allMembers(3) });
    const page = await open(context, baseURL!, '/account/tenants');
    await expect(page.getByTestId('switch-tenant-3')).toBeVisible();
    normal.scenario.members[2].enable = false;
    await page.getByTestId('switch-tenant-3').click();
    // 租户本身仍存在且启用，DataScopeMiddleware 放行；ValidateTenant 的 NotMember 失败 → HTTP 403 + 403 消息
    await expect(page.getByTestId('tenants-error')).toContainText(FORBIDDEN_TENANT_MESSAGE);
    await expect(page.getByText(FORBIDDEN_TENANT_MESSAGE, { exact: true })).toHaveCount(1);
    await expect(page.getByText(INVALID_TENANT_MESSAGE)).toHaveCount(0);
    await expect(page.locator(NO_TOAST)).toHaveCount(0);
    expect(normal.switchRequests).toHaveLength(1);
    expect((await context.cookies()).find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe('1');

    // 管理员：成员关系停用但租户启用 → 允许
    normal.scenario.isSystemAdmin = true;
    await page.reload();
    await expect(page.getByTestId('switch-tenant-3')).toBeVisible();
    const reloaded = page.waitForEvent('load');
    await page.getByTestId('switch-tenant-3').click();
    await reloaded;
    expect((await context.cookies()).find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe('3');
    await expect(page.getByTestId('current-tenant')).toContainText('Tenant-03');
  });
});

test.describe('菜单搜索 searchable=false', () => {
  const node = (patch: Record<string, unknown>) => ({
    parentId: 0,
    icon: '',
    visible: true,
    permissions: {},
    children: [],
    ...patch,
  });

  const menus = [
    node({
      id: 1,
      name: 'Admin',
      displayName: '系统管理',
      url: '/Admin',
      children: [
        node({ id: 2, parentId: 1, name: 'User', displayName: '用户', url: '/Admin/User', pinYin: 'yonghu', initials: 'yh' }),
        node({ id: 3, parentId: 1, name: 'Audit', displayName: '审计成员', url: '/Admin/Audit', pinYin: 'shenjichengyuan', initials: 'sjcy', searchable: false }),
        node({ id: 4, parentId: 1, name: 'TenantUser', displayName: '租户成员', url: '/Admin/TenantUser', visible: false, searchable: false, pinYin: 'zuhuchengyuan', initials: 'zhcy' }),
        node({ id: 5, parentId: 1, name: 'HiddenTool', displayName: '隐藏工具', url: '/Admin/HiddenTool', visible: false, pinYin: 'yincanggongju', initials: 'ycgj' }),
        node({ id: 6, parentId: 1, name: 'Role', displayName: '角色', url: '/Admin/Role', pinYin: 'juese', initials: 'js', searchable: true }),
      ],
    }),
  ];

  async function openSearch(page: Page) {
    await page.getByRole('button', { name: '搜索菜单', exact: true }).click();
    const input = page.getByPlaceholder('输入菜单名称、拼音或首字母');
    await expect(input).toBeVisible();
    return input;
  }

  test('搜索对话框不含 searchable=false，未标记菜单与隐藏菜单保持既有行为', async ({ context, baseURL }) => {
    await installMock(context, { initialTenantId: 1, tenants: makeTenants(1), members: allMembers(1), menus });
    const page = await open(context, baseURL!, '/home');
    const input = await openSearch(page);
    const results = page.locator('.menu-search-item');

    // 空关键字候选：可见且可搜索的菜单；审计成员（searchable=false）与隐藏菜单都不在其中
    await expect(results.filter({ hasText: '系统管理 / 用户' })).toHaveCount(1);
    await expect(results.filter({ hasText: '系统管理 / 角色' })).toHaveCount(1);
    await expect(results.filter({ hasText: '审计成员' })).toHaveCount(0);

    for (const keyword of ['成员', 'sjcy', 'shenji', 'zhcy', '租户成员']) {
      await input.fill(keyword);
      await expect(page.locator('.menu-search-item'), keyword).toHaveCount(0);
      await expect(page.getByText('没有匹配的菜单')).toBeVisible();
    }

    // 未标记的隐藏菜单沿用既有行为：不进入搜索结果
    await input.fill('隐藏工具');
    await expect(page.locator('.menu-search-item')).toHaveCount(0);

    // 其他菜单照常命中，拼音与首字母有效
    await input.fill('yh');
    await expect(page.locator('.menu-search-item')).toHaveCount(1);
    await expect(page.locator('.menu-search-item')).toContainText('用户');
    await input.fill('js');
    await expect(page.locator('.menu-search-item')).toContainText('角色');
  });

  test('侧栏菜单过滤同样排除 searchable=false，菜单树本身与导航不变', async ({ context, baseURL }) => {
    await installMock(context, { initialTenantId: 1, tenants: makeTenants(1), members: allMembers(1), menus });
    const page = await open(context, baseURL!, '/home');
    const aside = page.locator('.cube-aside');

    // 未搜索时 searchable=false 的可见菜单仍在菜单树中，可导航
    await expect(aside.getByText('审计成员', { exact: true })).toBeVisible();

    const filter = aside.getByPlaceholder('搜索菜单 (Ctrl+K)');
    await filter.fill('成员');
    await expect(aside.getByText('审计成员', { exact: true })).toHaveCount(0);

    await filter.fill('yh');
    await expect(aside.getByText('用户', { exact: true })).toBeVisible();
    await expect(aside.getByText('审计成员', { exact: true })).toHaveCount(0);

    await filter.fill('');
    await aside.getByText('审计成员', { exact: true }).click();
    await expect(page).toHaveURL(/\/Admin\/Audit$/);
  });

  test('searchable=false 的隐藏菜单仍用于页头菜单匹配和路由', async ({ context, baseURL }) => {
    await installMock(context, { initialTenantId: 1, tenants: makeTenants(1), members: allMembers(1), menus });
    const page = await open(context, baseURL!, '/Admin/TenantUser?tenantId=11');

    await expect(page.locator('.list-page-header')).toContainText('租户成员');
    await expect(page.locator('.t-table tbody tr').filter({ hasText: 'member-1' })).toBeVisible();
  });
});
