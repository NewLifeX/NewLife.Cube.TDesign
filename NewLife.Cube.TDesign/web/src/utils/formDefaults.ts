/**
 * 新增表单的查询参数预填（SPA-63r）。
 *
 * 从租户列表「成员管理」进入租户关系新增时，URL 会带 `tenantId`；新增表单打开时
 * 把查询参数回填到同名字段，省去用户手工查找。
 *
 * 只回填「表单里确实存在的字段」，且仅新增场景；编辑场景以详情为准，不被 URL 覆盖。
 * 取值兼容字段名大小写（`tenantId` / `TenantId`）。
 */
import type { DataField } from '@newlifex/cube';
import { readMeta } from '@/utils/fieldMeta';

/** 预填结果：字段模型键 → 值 */
export type QueryDefaults = Record<string, unknown>;

/**
 * 计算新增表单的查询参数预填值。
 *
 * @param fields 新增表单字段
 * @param query 路由查询参数
 * @param isEdit 是否编辑场景（编辑时不预填，详情优先）
 * @returns 字段名 → 预填值；只包含命中字段且值非空的项
 */
export function collectQueryDefaults(
  fields: DataField[],
  query: Record<string, unknown> | null | undefined,
  isEdit = false,
): QueryDefaults {
  if (isEdit || !query) return {};
  const result: QueryDefaults = {};
  for (const field of fields ?? []) {
    const name = String(readMeta(field, 'name') ?? '').trim();
    if (!name) continue;
    const value = readQueryValue(query, name);
    if (value === undefined || value === null || String(value).trim() === '') continue;
    result[name] = value;
  }
  return result;
}

/**
 * 按字段名（大小写不敏感）读取查询参数值；数组取首项。
 *
 * @param query 路由查询参数
 * @param name 字段名
 * @returns 归一后的标量值；未命中返回 undefined
 */
export function readQueryValue(query: Record<string, unknown>, name: string): unknown {
  const key = Object.keys(query ?? {}).find((item) => item.toLowerCase() === name.toLowerCase());
  if (!key) return undefined;
  const raw: unknown = query[key];
  if (Array.isArray(raw)) return raw.length ? raw[0] : undefined;
  return raw;
}
