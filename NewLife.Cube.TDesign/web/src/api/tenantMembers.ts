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
import { translate } from '@/utils/i18n';

const request = createRequest(
  createApiClient({
    baseURL: '',
    tokenManager: api.tokenManager,
    additionalRequestHeaders: () => ({ ...languageHeaders() }),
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
 * @param tenantId 租户编号
 * @returns 成员行列表
 */
export async function fetchTenantMembers(tenantId: number): Promise<TenantMemberRow[]> {
  const rows: Array<Record<string, unknown>> = [];
  const pageSize = 200;
  for (let pageIndex = 1; pageIndex <= 50; pageIndex++) {
    const res = await request<Record<string, unknown>[]>({
      url: '/Admin/TenantUser',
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
 * 拉取可分配角色（角色缓存列表）。
 *
 * @returns 角色选项
 */
export async function fetchTenantRoles(): Promise<TenantRoleOption[]> {
  const res = await request<Array<Record<string, unknown>>>({
    url: '/Admin/Role',
    method: 'get',
    params: { pageIndex: 1, pageSize: 200 },
  });
  return rowsOf(res)
    .map((row) => ({ id: Number(pick(row, 'id') ?? 0) || 0, name: String(pick(row, 'name') ?? '') }))
    .filter((role) => role.id > 0);
}

/**
 * 模糊搜索用户（复用 `/Cube/UserSearch`，取前 20 条）。
 *
 * @param keyword 关键字
 * @returns 用户选项，`label` 为昵称（附带用户名便于区分）
 */
export async function searchUsers(keyword: string): Promise<Array<{ value: number; label: string }>> {
  const res = await api.client.get('/Cube/UserSearch', { params: { key: keyword || undefined } });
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
    url: '/Admin/TenantUser/AddMember',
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
  await request({ url: '/Admin/TenantUser/ToggleMember', method: 'post', params: { id: memberId, enable } });
}

/**
 * 移除成员。
 *
 * @param memberId 成员关系编号
 */
export async function removeTenantMember(memberId: number): Promise<void> {
  await request({ url: '/Admin/TenantUser/RemoveMember', method: 'post', params: { id: memberId } });
}

/** 业务失败提示的统一文案（后端消息优先） */
export function tenantMemberError(ex: unknown): string {
  const message = (ex as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
  if (typeof message === 'string' && message.trim()) return message;
  return ex instanceof Error && ex.message ? ex.message : translate('操作失败');
}
