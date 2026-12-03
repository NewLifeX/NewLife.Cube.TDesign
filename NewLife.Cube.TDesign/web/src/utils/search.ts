/**
 * 搜索参数构建。
 *
 * 后端 /meta 下发的 search 字段约定：
 * - kind=keyword：统一关键字框（字段名通常是 q）
 * - kind=range：区间搜索，start 字段名即字段 name，end 为区间结束参数名
 * - 其它：普通条件（枚举 / 布尔 / 文本）
 *
 * 空值（null/undefined/空串/空数组）一律不提交，避免后端把空条件当过滤。
 */
import type { DataField } from '@newlifex/cube';

/** 是否关键字字段 */
export function isKeywordField(field: DataField): boolean {
  const name = (field.name ?? '').toLowerCase();
  return field.kind === 'keyword' || name === 'q' || name === 'keyword';
}

/** 是否区间字段 */
export function isRangeField(field: DataField): field is DataField & { end: string } {
  return field.kind === 'range' && !!field.end;
}

/** 值是否为空（用于剔除空条件） */
export function isEmptySearchValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * 从搜索表单构建请求参数。
 *
 * @param fields 搜索字段元数据
 * @param form 搜索表单模型
 * @returns 请求参数；区间字段同时产出 start/end 两个参数
 */
export function buildSearchParams(
  fields: DataField[],
  form: Record<string, unknown>,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  const rangeEnds = new Set<string>();

  for (const field of fields) {
    if (isRangeField(field)) {
      const start = form[field.name];
      const end = form[field.end];
      if (!isEmptySearchValue(start)) params[field.name] = start;
      if (!isEmptySearchValue(end)) params[field.end] = end;
      rangeEnds.add(field.end);
      continue;
    }
    const value = form[field.name];
    if (isEmptySearchValue(value)) continue;
    params[field.name] = typeof value === 'string' ? value.trim() : value;
  }

  // 区间结束值可能未出现在字段列表中（防御性剔除残留空值）
  for (const key of rangeEnds) {
    if (isEmptySearchValue(params[key])) delete params[key];
  }
  return params;
}

/** 关键字输入占位符 */
export function searchPlaceholder(field: DataField): string {
  if (isKeywordField(field)) return '请输入关键字';
  const label = field.displayName || field.name;
  if (field.typeName === 'Boolean') return `请选择${label}`;
  if (field.dataSource && Object.keys(field.dataSource).length > 0) return `请选择${label}`;
  if (isRangeField(field)) return `请选择${label}`;
  return `请输入${label}`;
}

/** 是否有任何搜索条件 */
export function hasSearchConditions(params: Record<string, unknown>): boolean {
  return Object.keys(params).length > 0;
}
