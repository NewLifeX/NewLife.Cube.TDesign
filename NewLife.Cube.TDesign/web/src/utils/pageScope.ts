/**
 * 动态页面请求作用域。
 *
 * 路由查询中的页面级参数（目前为 tenantId）只作用于当前实体页请求，
 * 由 API 请求钩子附加到该页面路径下的所有请求，避免列表、详情、导入导出等动作丢参。
 * 前端只负责透传，是否允许访问仍由服务端校验。
 */
import { isServiceApiPath } from '@newlifex/cube';

/** 页面级查询参数 */
export interface PageRequestQuery {
  /** 租户编号（来自路由 query.tenantId） */
  tenantId?: number;
}

/** 当前动态页面请求作用域 */
export interface PageRequestScope {
  /** 实体页面路径，如 /Admin/TenantUser */
  path: string;
  /** 需要附加到该页面请求的查询参数 */
  query: PageRequestQuery;
}

/** 请求配置中与本作用域相关的字段 */
export interface ScopedRequestConfig {
  url?: string;
  params?: unknown;
  /** 显式绑定的页面作用域；异步操作启动时捕获，避免请求发出时被新租户覆盖 */
  pageScope?: PageRequestScope | null;
}

/** 实际租户成员页路径；该页请求必须只使用路由 tenantId，且剔除服务端 TenantId 搜索字段的大小写变体 */
export const TENANT_USER_SCOPE_PATH = '/Admin/TenantUser';

let activeScope: PageRequestScope | null = null;

/**
 * 归一化租户编号：只接受正整数。
 *
 * 数组取首项，空值、0、负数、小数与非数字一律视为未提供，交由服务端给出明确错误。
 *
 * @param value 路由查询值
 * @returns 有效租户编号，或 undefined
 */
export function normalizeTenantId(value: unknown): number | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === null || raw === undefined) return undefined;
  const text = String(raw).trim();
  if (!text) return undefined;
  const id = Number(text);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

/**
 * 归一化页面路径：去掉协议/主机、/api 前缀、查询串与尾斜杠。
 *
 * @param value 请求地址或页面路径
 * @returns 以 / 开头的路径；无法解析时返回空串
 */
export function normalizePagePath(value: unknown): string {
  let text = String(value ?? '').trim();
  if (!text) return '';
  if (/^(?:https?:)?\/\//i.test(text)) {
    try {
      text = new URL(text, 'http://cube.local').pathname;
    } catch {
      /* 非法绝对地址时按原文继续归一化 */
    }
  } else {
    const cut = text.search(/[?#]/);
    if (cut >= 0) text = text.slice(0, cut);
  }
  if (!text.startsWith('/')) text = `/${text}`;
  text = text.replace(/^\/api(?=\/|$)/i, '');
  text = text.replace(/\/+$/, '');
  return text || '/';
}

/**
 * 是否为租户成员入口路径。
 *
 * 现有路由契约为 `/Admin/TenantUser`；ASP.NET 路由大小写不敏感，这里同样忽略大小写与尾斜杠。
 *
 * @param path 页面路径
 * @returns 是否租户成员入口
 */
export function isTenantUserScopePath(path: unknown): boolean {
  const normalized = normalizePagePath(path);
  return normalized.toLowerCase() === TENANT_USER_SCOPE_PATH.toLowerCase();
}

/**
 * 判断请求地址是否属于某个实体页。
 *
 * 路由契约大小写不敏感；比较时统一忽略大小写与尾斜杠。
 *
 * @param url 请求地址
 * @param path 实体页面路径
 * @returns 路径本身或其子路径返回 true
 */
export function isPageRequest(url: unknown, path: string): boolean {
  const target = normalizePagePath(path).toLowerCase();
  if (!target) return false;
  const actual = normalizePagePath(url).toLowerCase();
  return actual === target || actual.startsWith(`${target}/`);
}

/**
 * 设置当前动态页面请求作用域。
 *
 * tenantId 为空时写入空查询，确保同路由切换租户后不会再沿用旧值。
 *
 * @param path 实体页面路径
 * @param query 页面级查询参数
 */
export function setPageRequestScope(path: string, query: PageRequestQuery): void {
  const tenantId = normalizeTenantId(query.tenantId);
  activeScope = { path: normalizePagePath(path), query: tenantId ? { tenantId } : {} };
}

/**
 * 清除动态页面请求作用域。
 *
 * 传入路径时只清除匹配的作用域，避免旧组件卸载时清掉新页面刚设置的值。
 *
 * @param path 实体页面路径；不传时无条件清除
 */
export function clearPageRequestScope(path?: string): void {
  if (!path || !activeScope || normalizePagePath(path) === activeScope.path) activeScope = null;
}

/**
 * 获取当前作用域。
 *
 * @returns 当前作用域；未设置时返回 null
 */
export function getPageRequestScope(): PageRequestScope | null {
  return activeScope;
}

/**
 * 捕获当前作用域快照。
 *
 * 异步操作（确认框、详情回填、导出等）启动时保存快照，后续请求只使用该快照，
 * 不会被同路由切换租户后的新作用域重定向。
 *
 * @returns 作用域副本；未设置时返回 null
 */
export function capturePageRequestScope(): PageRequestScope | null {
  return activeScope ? { path: activeScope.path, query: { ...activeScope.query } } : null;
}

/**
 * 判断两个作用域是否相同（路径 + 租户编号）。
 *
 * @param a 作用域 A
 * @param b 作用域 B
 * @returns 相同返回 true
 */
export function isSamePageRequestScope(a: PageRequestScope | null, b: PageRequestScope | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.path === b.path && (a.query.tenantId ?? 0) === (b.query.tenantId ?? 0);
}

/**
 * 判断作用域快照是否仍是当前作用域。
 *
 * @param scope 作用域快照
 * @returns 仍为当前作用域时返回 true
 */
export function isCurrentPageRequestScope(scope: PageRequestScope | null): boolean {
  return isSamePageRequestScope(scope, activeScope);
}

/**
 * 把作用域快照显式绑定到请求配置。
 *
 * 请求钩子会优先使用 `pageScope`，因此已启动的旧操作不会因全局作用域切换而改投新租户。
 *
 * @param config 请求配置
 * @param scope 启动时捕获的作用域
 * @returns 带显式作用域的新配置
 */
export function scopeRequestConfig<T extends object>(config: T, scope: PageRequestScope | null): T & { pageScope: PageRequestScope | null } {
  return { ...config, pageScope: scope };
}

/** 是否为租户参数（服务端查询键大小写不敏感） */
function isTenantParamName(name: string): boolean {
  return name.toLowerCase() === 'tenantid';
}

/** 把作用域参数合并进请求参数；租户成员页先剔除所有 TenantId 大小写变体，再写入唯一路由 tenantId */
function mergeQuery(params: unknown, tenantId: number, stripTenantVariants: boolean): unknown {
  if (params instanceof URLSearchParams) {
    const next = new URLSearchParams(params);
    if (stripTenantVariants) {
      for (const key of [...next.keys()]) {
        if (isTenantParamName(key)) next.delete(key);
      }
    }
    next.set('tenantId', String(tenantId));
    return next;
  }
  if (params && typeof params === 'object' && !Array.isArray(params)) {
    const source = params as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (!stripTenantVariants || !isTenantParamName(key)) next[key] = value;
    }
    next.tenantId = tenantId;
    return next;
  }
  if (params === undefined || params === null) return { tenantId };
  return params;
}

/**
 * 请求钩子：当前实体页作用域内自动附加 tenantId。
 *
 * 只匹配当前页面路径本身及其子路径（/meta、/{id}、/charts、/export 等），
 * 服务接口与其他实体页请求不受影响。
 *
 * @param config 请求配置
 * @returns 合并参数后的同一配置对象
 */
export function applyPageRequestScope<T extends ScopedRequestConfig>(config: T): T {
  // 显式快照优先：确认框等异步操作启动后即使切换租户，也不会改投新租户
  const scope = config.pageScope === undefined ? activeScope : config.pageScope;
  const tenantId = scope?.query.tenantId;
  if (!scope || !tenantId) return config;
  // 只有租户成员入口启用路由租户作用域；普通实体页的 URL tenantId 与原 TenantId 筛选保持本仓原逻辑
  if (!isTenantUserScopePath(scope.path)) return config;
  // 排除服务接口
  const requestPath = normalizePagePath(config.url);
  if (isServiceApiPath(requestPath) || !isPageRequest(requestPath, scope.path)) return config;
  config.params = mergeQuery(config.params, tenantId, true);
  return config;
}
