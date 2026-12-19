/**
 * 用户导航（UserNav）的纯逻辑层。
 *
 * 对齐新版 Vue 的 `_User_Nav` 两类职责，并按本皮肤的既有路由收敛：
 * - 本人账户区：资料 / 账号安全 / 我的租户（多租户开启才显示）；
 * - 系统管理员查看指定用户：资料详情及关联数据列表。
 *
 * 这里不依赖 Vue、Pinia 或网络，便于单测覆盖权限、目标编号、激活态和链接生成。
 * 本皮肤的词表以简体中文原文为键，因此 `labelKey` 直接是中文原文。
 */

/** 用户导航图标语义名，由视图层映射到具体图标组件。 */
export type UserNavIcon = 'user' | 'lock' | 'building' | 'link' | 'key' | 'clock' | 'document' | 'bell';

/** 单个用户导航入口。 */
export interface UserNavItem {
  /** 稳定键 */
  key: string;
  /** 词表键（简体中文原文） */
  labelKey: string;
  /** 图标语义名 */
  icon: UserNavIcon;
  /** 路由路径（本皮肤既有路径） */
  path: string;
  /** 与目标用户相关的查询参数 */
  query: Record<string, string>;
  /** 是否为当前激活项 */
  active: boolean;
}

/** 用户导航上下文：本人账户或指定用户。 */
export interface UserNavModel {
  /** account=本人账户；user=指定用户上下文 */
  kind: 'account' | 'user';
  /** 指定用户编号；本人账户上下文为 0 */
  targetId: number;
  /** 导航项 */
  items: UserNavItem[];
}

/** 构建用户导航所需的最小输入。 */
export interface UserNavInput {
  /** 当前前端路由路径 */
  path: string;
  /** 当前路由查询参数 */
  query?: Record<string, unknown>;
  /** 当前路由参数（例如 /Detail/:id 的 id） */
  params?: Record<string, unknown>;
  /** 当前登录用户编号 */
  currentUserId?: number;
  /** 是否系统管理员（严格 true） */
  isSystemAdmin?: boolean;
  /** 是否开启多租户（严格 true） */
  enableTenant?: boolean;
}

type AccountKey = 'profile' | 'security' | 'tenants';

const ACCOUNT_ROUTES: Record<AccountKey, { path: string; label: string; icon: UserNavIcon }> = {
  profile: { path: '/account/profile', label: '资料', icon: 'user' },
  security: { path: '/account/security', label: '账号安全', icon: 'lock' },
  tenants: { path: '/account/tenants', label: '我的租户', icon: 'building' },
};

interface UserRouteDefinition {
  /** 路由末段（去连字符后的小写形式） */
  segment: string;
  /** 导航项稳定键 */
  key: string;
  label: string;
  icon: UserNavIcon;
  /** 目标实体路径（本皮肤既有路由） */
  path: string;
  /** 除目标编号外的固定查询参数 */
  fixedQuery?: Record<string, string>;
}

/**
 * 目标用户上下文的路由定义。顺序对齐新版 Vue 的 UserNav：
 * 资料详情 → 关联账号 → 令牌 → OAuth 日志 → 操作日志 → 通知记录。
 */
const USER_ROUTES: UserRouteDefinition[] = [
  { segment: 'detail', key: 'basic', label: '资料详情', icon: 'user', path: '/Admin/User/Detail' },
  { segment: 'userconnect', key: 'binds', label: '关联账号', icon: 'link', path: '/Admin/UserConnect' },
  { segment: 'usertoken', key: 'tokens', label: '令牌', icon: 'key', path: '/Admin/UserToken' },
  { segment: 'oauthlog', key: 'oauth', label: 'OAuth 日志', icon: 'clock', path: '/Admin/OAuthLog' },
  { segment: 'log', key: 'logs', label: '操作日志', icon: 'document', path: '/Admin/Log' },
  {
    segment: 'notificationrecord',
    key: 'notices',
    label: '通知记录',
    icon: 'bell',
    path: '/Admin/NotificationRecord',
    fixedQuery: { channel: 'InApp' },
  },
];

/** 关联列表：接受 `?userId=` 过滤，资料详情 / 编辑页不在其中。 */
const RELATION_SEGMENTS = new Set(['userconnect', 'usertoken', 'oauthlog', 'log', 'notificationrecord']);

/** 归一化路径键：去首尾斜杠、逐段小写并去掉连字符/下划线。 */
function pathKey(path: string): string {
  return String(path ?? '')
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean)
    .map((segment) => segment.toLowerCase().replace(/[-_]/g, ''))
    .join('/');
}

/** 将 query/params 中的标量取出，数组只取第一个值。 */
function scalar(value: unknown): unknown {
  if (Array.isArray(value)) return value[0];
  return value;
}

/**
 * 解析正整数用户编号。
 *
 * 只接受十进制正整数字符串或安全范围内的正整数，拒绝 0、负数、小数、科学计数法、
 * 十六进制与夹带其他字符的值，避免把异常查询串带入请求或链接。
 *
 * @param value 原始值
 * @returns 正整数编号；无效返回 0
 */
export function parseUserId(value: unknown): number {
  const raw = scalar(value);
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
  }
  if (typeof raw !== 'string') return 0;
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return 0;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

/** 识别本人账户路径。 */
export function resolveAccountKey(path: string): AccountKey | null {
  const key = pathKey(path);
  if (key === 'account/profile') return 'profile';
  if (key === 'account/security') return 'security';
  if (key === 'account/tenants') return 'tenants';
  return null;
}

/**
 * 识别指定用户上下文路径。
 *
 * 支持 /Admin/User/Detail（含 /Detail/:id）、/Admin/User/Edit 及五类关联列表；
 * 也兼容大小写与连字符/下划线差异。
 */
export function resolveUserRouteKey(path: string): string | null {
  const key = pathKey(path);
  if (!key) return null;
  if (key === 'admin/user/detail' || key.startsWith('admin/user/detail/')) return 'basic';
  if (key === 'admin/user/edit' || key.startsWith('admin/user/edit/')) return 'basic';
  for (const route of USER_ROUTES) {
    if (route.key === 'basic') continue;
    if (key === `admin/${route.segment}`) return route.key;
  }
  return null;
}

/**
 * 从当前路由信息解析目标用户编号。
 *
 * 优先级：路径参数 `id` → 查询参数 `userId` → 查询参数 `Id`/`id`（仅资料详情、编辑等
 * 用户主对象页面）。关联列表页上出现的普通记录 `id` 不会被当成用户编号。
 *
 * @param input 路由路径、查询参数与路径参数
 * @returns 正整数编号；无法确定返回 0
 */
export function resolveTargetUserId(input: Pick<UserNavInput, 'path' | 'query' | 'params'>): number {
  const fromParam = parseUserId(input.params?.id);
  if (fromParam) return fromParam;

  const fromUserId = parseUserId(input.query?.userId);
  if (fromUserId) return fromUserId;

  const key = pathKey(input.path);
  const isUserObjectPath =
    key === 'admin/user/detail' ||
    key.startsWith('admin/user/detail/') ||
    key === 'admin/user/edit' ||
    key.startsWith('admin/user/edit/');
  if (isUserObjectPath) {
    return parseUserId(input.query?.Id) || parseUserId(input.query?.id);
  }
  return 0;
}

/**
 * 构建用户导航模型。
 *
 * 返回 null 表示当前页面不属于用户上下文。安全边界：
 * - 查询参数中的他人编号对非系统管理员无效；
 * - 系统管理员身份、当前用户编号缺失或非正整数时不生成他人用户导航；
 * - 本人账户页即使 enableTenant 短暂为 false，只要已在租户页就保留租户项。
 *
 * @param input 当前路由与用户状态
 * @returns 导航模型；非用户上下文返回 null
 */
export function buildUserNavModel(input: UserNavInput): UserNavModel | null {
  const accountKey = resolveAccountKey(input.path);
  if (accountKey) {
    const showTenants = input.enableTenant === true || accountKey === 'tenants';
    const items: UserNavItem[] = (['profile', 'security'] as AccountKey[])
      .concat(showTenants ? ['tenants'] : [])
      .map((key) => {
        const route = ACCOUNT_ROUTES[key];
        return {
          key,
          labelKey: route.label,
          icon: route.icon,
          path: route.path,
          query: {},
          active: key === accountKey,
        };
      });
    return { kind: 'account', targetId: 0, items };
  }

  const activeKey = resolveUserRouteKey(input.path);
  if (!activeKey) return null;

  const targetId = resolveTargetUserId(input);
  if (!targetId) return null;

  const currentId = parseUserId(input.currentUserId);
  const allowed = input.isSystemAdmin === true || (currentId > 0 && targetId === currentId);
  if (!allowed) return null;

  const items: UserNavItem[] = USER_ROUTES.map((route) => ({
    key: route.key,
    labelKey: route.label,
    icon: route.icon,
    path: route.path,
    query: { ...(route.fixedQuery ?? {}), [route.key === 'basic' ? 'Id' : 'userId']: String(targetId) },
    active: route.key === activeKey,
  }));
  return { kind: 'user', targetId, items };
}

/**
 * 从路由查询中提取用户上下文列表页的初始筛选值。
 *
 * 仅作用于五类用户关联列表：`userId` 映射为搜索字段 `UserId`，通知记录的 `channel`
 * 映射为 `Channel`。资料详情 / 编辑页不参与，普通页面不受影响。
 *
 * @param path 当前路由路径
 * @param query 当前路由查询参数
 * @returns 搜索字段名 → 值（仅包含能解析出的项）
 */
export function buildUserContextSearch(path: string, query: Record<string, unknown>): Record<string, unknown> {
  const key = pathKey(path);
  const parts = key.split('/');
  const isRelation = parts.length === 2 && parts[0] === 'admin' && RELATION_SEGMENTS.has(parts[1]);
  if (!isRelation) return {};

  const result: Record<string, unknown> = {};
  const userId = parseUserId(query?.userId);
  if (userId) result.UserId = userId;
  if (parts[1] === 'notificationrecord') {
    const channel = scalar(query?.channel);
    if (typeof channel === 'string' && channel.trim()) result.Channel = channel.trim();
  }
  return result;
}

/**
 * 当前登录用户是否可以使用 URL 里的 `userId` 过滤。
 *
 * 只有系统管理员，或目标就是本人时才允许；无 `isSystemAdmin` 字段按无权限。
 * 非管理员页面不得把他人编号写入搜索表单，否则会泄露目标姓名并展示无权限数据。
 *
 * @param input 查询参数与当前用户状态
 * @returns 是否允许应用用户上下文过滤
 */
export function isUserContextAllowed(input: {
  query?: Record<string, unknown>;
  currentUserId?: number;
  isSystemAdmin?: boolean;
}): boolean {
  const targetId = parseUserId(input.query?.userId);
  if (!targetId) return false;
  if (input.isSystemAdmin === true) return true;
  const currentId = parseUserId(input.currentUserId);
  return currentId > 0 && currentId === targetId;
}

/**
 * 把路由查询派生的用户上下文筛选写入搜索表单。
 *
 * 只在元数据里确实存在该搜索字段（忽略大小写）时写入；返回写入的字段名列表。
 *
 * @param path 当前路由路径
 * @param query 当前路由查询参数
 * @param fields 当前页面的可搜索字段
 * @param form 搜索表单（就地修改）
 * @returns 写入的字段名
 */
export function applyUserContextSearch(
  path: string,
  query: Record<string, unknown>,
  fields: Array<{ name?: string }>,
  form: Record<string, unknown>,
): string[] {
  const wanted = buildUserContextSearch(path, query);
  const applied: string[] = [];
  for (const [name, value] of Object.entries(wanted)) {
    const field = fields.find((item) => (item.name ?? '').toLowerCase() === name.toLowerCase());
    if (!field?.name) continue;
    form[field.name] = value;
    applied.push(field.name);
  }
  return applied;
}
