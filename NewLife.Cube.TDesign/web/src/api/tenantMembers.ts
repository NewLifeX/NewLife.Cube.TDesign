/**
 * 租户成员接口（SPA-63r）。
 *
 * 成员管理页专用：列表走实体页 `/Admin/TenantUser?tenantId=`，加入成员走
 * `POST /Admin/TenantUser/AddMember`（参数 tenantId / userId / roleIds 均为简单参数，
 * 按查询字符串绑定），停用/移除走 ToggleMember / RemoveMember。
 *
 * 不注册全局错误弹窗：调用处按后端真实消息提示一次，避免与全局拦截器重复。
 */
import { createApiClient, createRequest } from '@newlifex/cube';
import { api, handleUnauthorized } from '@/api';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';
import { translate } from '@/utils/i18n';

const request = createRequest(
  createApiClient({
    baseURL: '',
    tokenManager: api.tokenManager,
    // 成员页操作的是当前租户下的关系：带语言头，租户头沿用全局口径
    additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
    onUnauthorized: handleUnauthorized,
  }),
);

/** 成员行（列表投影的键可能是 camelCase 或 PascalCase） */
export interface TenantMemberRow {
  /** 成员关系编号（停用/移除使用） */
  id: number;
  /** 用户编号 */
  userId: number;
  /** 用户显示名 */
  userName: string;
  /** 角色名称 */
  roleNames: string;
  /** 是否启用 */
  enable: boolean;
  /** 加入时间 */
  joinedAt: string;
}

/** 关联角色（租户可用角色） */
export interface TenantRoleOption {
  id: number;
  name: string;
}

/** 大小写不敏感读字段 */
function pick(source: Record<string, unknown>, name: string): unknown {
  if (name in source) return source[name];
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : source[key];
}

/**
 * 列表行 → 成员行。
 *
 * @param row 列表数据行
 * @returns 归一后的成员行
 */
export function toMemberRow(row: Record<string, unknown>): TenantMemberRow {
  return {
    id: Number(pick(row, 'id') ?? 0) || 0,
    userId: Number(pick(row, 'userId') ?? 0) || 0,
    userName: String(pick(row, 'userName') ?? pick(row, 'name') ?? ''),
    roleNames: String(pick(row, 'roleNames') ?? pick(row, 'roleName') ?? ''),
    enable: pick(row, 'enable') !== false && pick(row, 'enable') !== 'false',
    joinedAt: String(pick(row, 'createTime') ?? pick(row, 'joinedAt') ?? ''),
  };
}

/** 分页列表数据行 */
function rowsOf(res: unknown): Array<Record<string, unknown>> {
  const body = res as { data?: unknown } | undefined;
  const data = body?.data;
  return Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [];
}

/**
 * 拉取某租户的全部成员（接口仍分页，逐页拉完）。
 *
 * 主仓 `TenantUserController` 继承实体控制器，列表走 API 路由 `/api/Admin/TenantUser`（`?tenantId=` 过滤），
 * 不存在单独的读路径；这里统一带租户编号，缺失时直接返回空，避免误拉全员。
 *
 * @param tenantId 租户编号
 * @returns 成员行列表
 */
export async function fetchTenantMembers(tenantId: number): Promise<TenantMemberRow[]> {
  if (!tenantId) return [];
  const rows: Array<Record<string, unknown>> = [];
  const pageSize = 200;
  for (let pageIndex = 1; pageIndex <= 50; pageIndex++) {
    const res = await request<Record<string, unknown>[]>({
      url: '/api/Admin/TenantUser',
      method: 'get',
      params: { tenantId, pageIndex, pageSize },
    });
    const chunk = rowsOf(res);
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows.map(toMemberRow).filter((row) => row.id > 0);
}

/**
 * 拉取可分配角色：按当前租户过滤（只看该租户允许的角色，避免出现其它租户/系统角色）。
 *
 * @param tenantId 租户编号
 * @returns 角色选项；租户不存在或无角色时返回空数组
 */
export async function fetchTenantRoles(tenantId: number): Promise<TenantRoleOption[]> {
  if (!tenantId) return [];
  const tenantRes = await request<Record<string, unknown>>({ url: `/api/Admin/Tenant/${tenantId}`, method: 'get' });
  const tenant = (tenantRes?.data ?? {}) as Record<string, unknown>;
  const allowed = String(pick(tenant, 'roleIds') ?? '')
    .split(/[,;]/)
    .map((item) => Number(item.trim()) || 0)
    .filter((id) => id > 0);

  const res = await request<Array<Record<string, unknown>>>({
    url: '/api/Admin/Role',
    method: 'get',
    params: { pageIndex: 1, pageSize: 200 },
  });
  const roles = rowsOf(res)
    .map((row) => ({ id: Number(pick(row, 'id') ?? 0) || 0, name: String(pick(row, 'name') ?? '') }))
    .filter((role) => role.id > 0);
  // 租户配置了角色范围时只保留范围内的角色；未配置（空）时沿用全部角色（与后端 TenantMemberRules 一致）
  return allowed.length ? roles.filter((role) => allowed.includes(role.id)) : roles;
}

/**
 * 模糊搜索用户（复用 `/Cube/UserSearch`，取前 20 条），带当前租户作用域，避免搜到其它租户的用户。
 *
 * @param keyword 关键字
 * @param tenantId 租户编号（附加为查询参数，服务端按租户数据权限过滤）
 * @returns 用户选项，`label` 为昵称（附带用户名便于区分）
 */
export async function searchUsers(
  keyword: string,
  tenantId?: number,
): Promise<Array<{ value: number; label: string }>> {
  const res = await api.client.get('/Cube/UserSearch', {
    params: { key: keyword || undefined, tenantId: tenantId || undefined },
  });
  const list = rowsOf(res).slice(0, 20);
  return list
    .map((row) => {
      const id = Number(pick(row, 'id') ?? 0) || 0;
      if (!id) return null;
      const name = String(pick(row, 'displayName') ?? pick(row, 'name') ?? '');
      const account = String(pick(row, 'name') ?? '');
      return { value: id, label: name && account && name !== account ? `${name}（${account}）` : name || account || `#${id}` };
    })
    .filter((item): item is { value: number; label: string } => item != null);
}

/**
 * 把用户加入租户。
 *
 * @param tenantId 租户编号
 * @param userId 用户编号
 * @param roleIds 角色组编号
 */
export async function addTenantMember(tenantId: number, userId: number, roleIds: number[]): Promise<void> {
  await request({
    url: '/api/Admin/TenantUser/AddMember',
    method: 'post',
    params: { tenantId, userId, roleIds: roleIds.join(',') },
  });
}

/**
 * 启用/停用成员。
 *
 * @param memberId 成员关系编号
 * @param enable 是否启用
 */
export async function toggleTenantMember(memberId: number, enable: boolean): Promise<void> {
  await request({ url: '/api/Admin/TenantUser/ToggleMember', method: 'post', params: { id: memberId, enable } });
}

/**
 * 移除成员。
 *
 * @param memberId 成员关系编号
 */
export async function removeTenantMember(memberId: number): Promise<void> {
  await request({ url: '/api/Admin/TenantUser/RemoveMember', method: 'post', params: { id: memberId } });
}

/** 业务失败提示的统一文案（后端消息优先） */
export function tenantMemberError(ex: unknown): string {
  const message = (ex as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
  if (typeof message === 'string' && message.trim()) return message;
  return ex instanceof Error && ex.message ? ex.message : translate('操作失败');
}
