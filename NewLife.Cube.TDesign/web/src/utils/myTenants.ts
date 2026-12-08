/**
 * 我的租户（GET /Auth/Tenants）的数据归一、判定与错误提取。
 *
 * 后端只返回当前用户本人的成员关系，包含停用成员关系与停用租户；是否可切换以后端 canSwitch 为准
 * （系统管理员即使成员关系停用，只要租户启用也可切换），前端不自行放宽或收紧。
 * SwitchTenant(Int32 tenantId) 是简单参数，按查询字符串绑定，tenantId=0 是合法的“管理后台”。
 */
import { ref, type Ref } from 'vue';
import { translate } from '@/utils/i18n';

/** 租户成员关系（对齐后端 TenantMembership） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code: string;
  /** 租户名称 */
  name: string;
  /** 成员关系是否启用 */
  enable: boolean;
  /** 租户本身是否启用 */
  tenantEnable: boolean;
  /** 租户内角色名称 */
  roleNames: string;
  /** 加入时间 */
  joinTime: string;
  /** 是否当前租户 */
  isCurrent: boolean;
  /** 后端是否允许切换 */
  canSwitch: boolean;
}

/** /Auth/Tenants 响应 */
export interface TenantMembershipResult {
  /** 是否开启多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId: number;
  /** 是否系统管理员 */
  isSystemAdmin: boolean;
  /** 全部成员关系 */
  items: TenantMembership[];
}

/** /Auth/Info 中与当前租户相关的字段 */
export interface TenantUserLike {
  tenantId?: number;
  tenantName?: string;
  tenantCode?: string;
}

/** 当前租户展示信息 */
export interface CurrentTenantView {
  /** 是否位于管理后台（tenantId=0） */
  isAdminConsole: boolean;
  /** 显示名；管理后台时为空，由界面显示“管理后台” */
  name: string;
  /** 租户编码 */
  code: string;
}

/** 租户接口请求配置（交给共享请求层，params 表示查询字符串） */
export interface TenantRequestConfig {
  url: string;
  method: 'get' | 'post';
  params?: { tenantId: number };
}

/** 按名称读取字段，兼容 PascalCase 序列化 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? source[key] : undefined;
}

function toBool(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  return value === true || value === 1 || value === 'true';
}

function toNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function toText(value: unknown): string {
  return value === undefined || value === null ? '' : String(value).trim();
}

/** 归一单条成员关系；缺少有效租户编号的脏数据丢弃 */
export function normalizeMembership(value: unknown): TenantMembership | null {
  if (!value || typeof value !== 'object') return null;
  const source = value as Record<string, unknown>;
  const tenantId = toNumber(pick(source, 'tenantId'));
  if (tenantId <= 0) return null;
  return {
    tenantId,
    code: toText(pick(source, 'code')),
    name: toText(pick(source, 'name')),
    // 缺失时不凭空声称“已停用”；canSwitch 缺失则不允许切换，以后端为准
    enable: toBool(pick(source, 'enable'), true),
    tenantEnable: toBool(pick(source, 'tenantEnable'), true),
    roleNames: toText(pick(source, 'roleNames')),
    joinTime: toText(pick(source, 'joinTime')),
    isCurrent: toBool(pick(source, 'isCurrent'), false),
    canSwitch: toBool(pick(source, 'canSwitch'), false),
  };
}

/**
 * /Auth/Tenants 的 data 是否完整可信。
 *
 * 必须是对象且带布尔 enableTenant；开启多租户时还必须有数值 currentTenantId 和合法的 items 数组
 * （每项都带有效租户编号）。残缺响应不能当作“未开启多租户”或“没有加入任何租户”展示，调用方按加载失败处理。
 */
export function isValidTenantPayload(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const source = value as Record<string, unknown>;
  const enable = pick(source, 'enableTenant');
  if (typeof enable !== 'boolean') return false;
  if (!enable) return true;

  const current = pick(source, 'currentTenantId');
  if (typeof current !== 'number' || !Number.isFinite(current)) return false;
  const items = pick(source, 'items');
  return Array.isArray(items) && items.every((item) => normalizeMembership(item) !== null);
}

/** 归一 /Auth/Tenants 响应，容忍空数据与缺失集合；是否可信由 isValidTenantPayload 判定 */
export function normalizeTenantResult(value: unknown): TenantMembershipResult {
  const source = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const rawItems = pick(source, 'items');
  const items = Array.isArray(rawItems)
    ? rawItems.map(normalizeMembership).filter((item): item is TenantMembership => item !== null)
    : [];
  return {
    enableTenant: toBool(pick(source, 'enableTenant'), false),
    currentTenantId: toNumber(pick(source, 'currentTenantId')),
    isSystemAdmin: toBool(pick(source, 'isSystemAdmin'), false),
    items,
  };
}

/** 租户显示名：名称 → 编码 → #编号 */
export function tenantNameOf(item: TenantMembership): string {
  return item.name || item.code || `#${item.tenantId}`;
}

/** 是否当前租户：后端 isCurrent 优先，其次比较当前租户编号 */
export function isCurrentTenant(item: TenantMembership, currentTenantId = 0): boolean {
  return item.isCurrent || (currentTenantId > 0 && item.tenantId === currentTenantId);
}

/** 是否允许切换：当前租户不可切换，且后端 canSwitch 必须为 true */
export function canSwitchTenant(item: TenantMembership, currentTenantId = 0): boolean {
  return item.canSwitch && !isCurrentTenant(item, currentTenantId);
}

/** 停用原因词条键（原文即词表键）；全部启用时为空数组 */
export function disabledReasons(item: TenantMembership): string[] {
  const reasons: string[] = [];
  if (!item.tenantEnable) reasons.push('租户已停用');
  if (!item.enable) reasons.push('成员关系已停用');
  return reasons;
}

/**
 * 状态词条键（原文即词表键），区分租户停用与成员关系停用，并以后端 canSwitch 为准说明是否仍可切换。
 *
 * 系统管理员的成员关系停用但租户启用时 canSwitch 为 true，此时明确写“管理员仍可切换”，
 * 避免“已停用”与“可切换”并存的矛盾展示。
 */
export function statusKeyOf(item: TenantMembership): string {
  if (!item.tenantEnable && !item.enable) return '租户与成员关系均已停用';
  if (!item.tenantEnable) return '租户已停用';
  if (!item.enable) return item.canSwitch ? '成员关系已停用（管理员仍可切换）' : '成员关系已停用';
  return '已启用';
}

/** 系统管理员不在管理后台时，显示“返回管理后台”入口 */
export function showReturnToAdmin(result: TenantMembershipResult): boolean {
  return result.enableTenant && result.isSystemAdmin && result.currentTenantId !== 0;
}

/**
 * 解析当前租户。
 *
 * 系统管理员可进入本人并非成员的租户，此时 items 中没有对应条目，
 * 必须回退 /Auth/Info 的 tenantName/tenantCode，不能显示空白。
 */
export function resolveCurrentTenant(result: TenantMembershipResult, user?: TenantUserLike | null): CurrentTenantView {
  const current = result.currentTenantId;
  if (current === 0) return { isAdminConsole: true, name: '', code: '' };

  const item = result.items.find((row) => isCurrentTenant(row, current));
  if (item) return { isAdminConsole: false, name: tenantNameOf(item), code: item.code };

  const sameTenant = !user?.tenantId || user.tenantId === current;
  const name = sameTenant ? user?.tenantName || user?.tenantCode || '' : '';
  return { isAdminConsole: false, name: name || `#${current}`, code: sameTenant ? user?.tenantCode || '' : '' };
}

/** 加入时间文本：后端未填写时为 0001-01-01，统一显示占位符 */
export function formatJoinTime(value?: string | null): string {
  const text = String(value ?? '').trim();
  if (!text || text.startsWith('0001-01-01')) return '-';
  return text.replace('T', ' ').slice(0, 19);
}

/**
 * 切换响应是否业务成功：必须是 code===0 且 data===true 的 JSON 对象。
 *
 * HTTP 200 的 HTML/登录页、204、空体、data 非 true 都不算成功，避免误清本地租户并刷新页面。
 * code≠0 的响应在共享请求层已被抛为 ApiError，不会走到这里。
 */
export function isSwitchSuccess(body: unknown): boolean {
  if (!body || typeof body !== 'object') return false;
  const result = body as { code?: unknown; data?: unknown };
  return result.code === 0 && result.data === true;
}

/** 已有切换在进行时拒绝重复调用 */
export class TenantSwitchBusyError extends Error {
  constructor() {
    super('Tenant switch is already in progress');
    this.name = 'TenantSwitchBusyError';
  }
}

/** 是否“切换进行中”被拒绝；调用方应静默忽略，不提示 */
export function isSwitchBusyError(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'TenantSwitchBusyError';
}

/** 切换锁：同一时刻只允许一个租户切换，页面与顶栏共用，进行中禁用所有切换入口 */
export interface SwitchGuard {
  /** 正在切换的租户编号；空闲为 null（0 表示管理后台，必须用 null 判空） */
  current: Ref<number | null>;
  /**
   * 在锁内执行切换。已有切换时抛 TenantSwitchBusyError，不执行任务。
   * 失败释放锁；成功保持锁定，因为调用方随后整页刷新，期间不应再触发切换。
   */
  run<T>(tenantId: number, task: () => Promise<T>): Promise<T>;
}

/** 创建切换锁 */
export function createSwitchGuard(): SwitchGuard {
  const current = ref<number | null>(null);
  return {
    current,
    async run<T>(tenantId: number, task: () => Promise<T>): Promise<T> {
      if (current.value !== null) throw new TenantSwitchBusyError();
      current.value = tenantId;
      try {
        return await task();
      } catch (error) {
        current.value = null;
        throw error;
      }
    },
  };
}

/** 读取租户列表的请求配置 */
export function buildTenantListRequest(): TenantRequestConfig {
  return { url: '/Auth/Tenants', method: 'get' };
}

/**
 * 切换租户的请求配置。
 *
 * tenantId 放查询字符串而不是 JSON 体，0 必须原样保留（管理后台）。
 */
export function buildSwitchTenantRequest(tenantId: number): TenantRequestConfig {
  if (!Number.isInteger(tenantId) || tenantId < 0) throw new RangeError(`Invalid tenantId: ${tenantId}`);
  return { url: '/Auth/SwitchTenant', method: 'post', params: { tenantId } };
}

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  code?: unknown;
  isAxiosError?: unknown;
  response?: { status?: unknown; message?: unknown; code?: unknown; data?: unknown };
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 响应体里的业务消息；纯文本响应体只接受非 HTML 的短文本 */
function bodyMessage(data: unknown): string {
  if (typeof data === 'string') {
    const text = data.trim();
    return text && text.length <= 300 && !text.startsWith('<') ? text : '';
  }
  if (!data || typeof data !== 'object') return '';
  const body = data as Record<string, unknown>;
  return textOf(body.message) || textOf(body.detailsMessage) || textOf(body.description);
}

/** 是否 401（HTTP 401，或业务码 401/4001）；这类错误由全局未授权处理接管，页面不再提示 */
export function isUnauthorizedError(error: unknown): boolean {
  const err = (error ?? {}) as ErrorLike;
  if (err.response?.status === 401) return true;
  return err.name === 'ApiError' && (err.code === 401 || err.code === 4001);
}

/** 是否网络层错误：请求已发出但没有任何响应 */
export function isNetworkError(error: unknown): boolean {
  const err = (error ?? {}) as ErrorLike;
  return err.isAxiosError === true && !err.response;
}

/**
 * 提取用户可读的错误原因。
 *
 * 优先使用后端真实消息（HTTP 错误体 `message` 或业务 ApiError 的 `message`）；
 * 网络错误给出统一的网络提示；拿不到真实消息时返回兜底文案，不展示 axios 的状态码占位消息。
 *
 * @param error 捕获到的异常
 * @param fallback 无法提取真实消息时的兜底文案
 * @returns 可直接展示的消息
 */
export function tenantErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback;
  const err = error as ErrorLike;

  // 业务码错误：消息位于 response.message，response.data 是业务数据而不是错误体
  if (err.name === 'ApiError') {
    const own = textOf(err.message);
    return textOf(err.response?.message) || (/^API error: /.test(own) ? '' : own) || fallback;
  }

  const httpMessage = bodyMessage(err.response?.data);
  if (httpMessage) return httpMessage;

  if (isNetworkError(error)) return translate('网络连接失败，请检查网络后重试');
  if (err.isAxiosError === true) return fallback;

  return textOf(err.message) || fallback;
}
