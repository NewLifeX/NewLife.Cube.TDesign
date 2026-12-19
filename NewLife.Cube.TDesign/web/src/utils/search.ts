/**
 * 搜索项的判定与参数构建。
 *
 * `/meta.search` 下发的字段经过 SPA-20r 约定后，渲染与参数构建需保持同一口径：
 * - 无数据源、无映射的纯数值列（`isBareNumericSearchField`）界面不渲染，也不参与请求参数；
 * - 关联键字段（mapProvider 无数据源）提交显示名，后端按关联键字段做模糊匹配。
 *
 * 字段类型判定沿用以下口径：
 * - kind=keyword：统一关键字框（字段名通常是 q）
 * - kind=range：区间搜索，start 字段名即字段 name，end 为区间结束参数名
 * - dataSource / lovCode / typeName：决定枚举、多选、LOV、布尔、数值、日期与地区控件
 *
 * 空值（null/undefined/空串/空数组）一律不提交，避免后端把空条件当过滤。
 * 多选值提交为逗号串，与后端 `roleId=1,2` 的解析口径一致。
 */
import type { DataField } from '@newlifex/cube';
import { isBareNumericSearchField } from '@/utils/fieldMeta';
import { translate } from '@/utils/i18n';

/** 是否关键字字段 */
export function isKeywordField(field: DataField): boolean {
  const name = (field.name ?? '').toLowerCase();
  return field.kind === 'keyword' || name === 'q' || name === 'keyword';
}

/** 是否大基数关联字段（用户等），需远程模糊选择 */
export function isUserField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'user';
}

/** 是否区间字段 */
export function isRangeField(field: DataField): field is DataField & { end: string } {
  return field.kind === 'range' && !!field.end;
}

/** 是否有字典/数据源选项 */
export function hasOptions(field: DataField): boolean {
  return (field.dataSource && Object.keys(field.dataSource).length > 0) || !!field.lovCode;
}

/** 是否布尔字段（无字典时才用是/否单选） */
export function isBooleanSearchField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'boolean' && !(field.dataSource && Object.keys(field.dataSource).length > 0);
}

/** 是否多选 */
export function isMultiSearchField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  return field.multiple === true || itemType.includes('multiple') || itemType === 'checkbox';
}

/** 是否日期/时间字段 */
export function isDateSearchField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'datetime' || type === 'date' || type === 'datetimeoffset';
}

/** 是否包含时间的日期字段 */
export function isDateTimeSearchField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'datetime' || type === 'datetimeoffset';
}

/** 是否数值字段（含金额/百分比等） */
export function isNumberSearchField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return ['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float'].includes(type);
}

/** 是否时长字段 */
export function isTimeSpanSearchField(field: DataField): boolean {
  return (field.itemType ?? '').toLowerCase().includes('timespan');
}

/** 是否地区字段 */
export function isAreaSearchField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  return itemType.startsWith('area');
}

/** 是否 LOV 字段（无本地数据源） */
export function isLovSearchField(field: DataField): boolean {
  return !!field.lovCode && !(field.dataSource && Object.keys(field.dataSource).length > 0);
}

/** 值是否为空（用于剔除空条件） */
export function isEmptySearchValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * 过滤掉界面不渲染的搜索字段（裸数值列），供表单参数构建统一使用。
 *
 * @param fields 搜索字段元数据
 * @returns 实际参与渲染与查询的字段
 */
export function visibleSearchFields(fields: DataField[]): DataField[] {
  // itemType=user 的关联字段按远程用户选择渲染（大基数），不能当“裸数值列”隐藏，
  // 否则 /Admin/UserConnect?userId= 等用户上下文过滤在界面上没有入口。
  return (fields ?? []).filter(
    (field) => !isKeywordField(field) && (isUserField(field) || !isBareNumericSearchField(field)),
  );
}

/**
 * 从搜索表单构建请求参数。
 *
 * @param fields 搜索字段元数据
 * @param form 搜索表单模型
 * @returns 请求参数；区间字段同时产出 start/end 两个参数
 */
export function buildSearchParams(fields: DataField[], form: Record<string, unknown>): Record<string, unknown> {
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
    if (Array.isArray(value)) {
      if (value.length) params[field.name] = value.map(String).join(',');
      continue;
    }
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
  if (isKeywordField(field)) return translate('请输入关键字');
  const label = translate(field.displayName || field.name);
  if (isBooleanSearchField(field) || hasOptions(field)) return translate('请选择{0}', label);
  if (isRangeField(field)) return translate('请选择{0}', label);
  return translate('请输入{0}', label);
}

/** 始终不参与业务筛选的键：分页与排序 */
const NON_BUSINESS_KEYS = new Set(['page', 'pageindex', 'pagesize', 'sort', 'desc']);

/** 业务筛选判断选项 */
export interface BusinessFilterOptions {
  /** 是否排除租户参数；仅租户成员页需要，普通实体页的 TenantId 是有效业务筛选 */
  excludeTenant?: boolean;
}

/** 是否为租户参数键（大小写不敏感） */
function isTenantSearchKey(key: string): boolean {
  return key.toLowerCase() === 'tenantid';
}

/** 是否为非业务筛选键（大小写不敏感）；租户参数按调用方场景决定是否排除 */
export function isNonBusinessSearchKey(key: string, options: BusinessFilterOptions = {}): boolean {
  if (NON_BUSINESS_KEYS.has(key.toLowerCase())) return true;
  return options.excludeTenant === true && isTenantSearchKey(key);
}

/**
 * 是否至少有一个独立的业务筛选条件
 *
 * @param params 搜索/删除参数
 * @param options 业务筛选选项；租户成员页需排除 TenantId 变体
 */
export function hasSearchConditions(
  params: Record<string, unknown>,
  options: BusinessFilterOptions = {},
): boolean {
  return Object.keys(params).some((key) => !isNonBusinessSearchKey(key, options));
}

/**
 * 条件摘要：`名称: 值` 列表，用于删除全部确认；只展示独立业务条件
 *
 * @param fields 搜索字段
 * @param form 搜索表单
 * @param options 业务筛选选项；租户成员页需排除 TenantId 变体
 */
export function describeSearchConditions(
  fields: DataField[],
  form: Record<string, unknown>,
  options: BusinessFilterOptions = {},
): string[] {
  const params = buildSearchParams(fields, form);
  const labels = new Map<string, string>();
  for (const field of fields) {
    labels.set(field.name, field.displayName || field.name);
    if (isRangeField(field)) labels.set(field.end, `${field.displayName || field.name}（止）`);
  }
  return Object.entries(params)
    .filter(([key]) => !isNonBusinessSearchKey(key, options))
    .map(([key, value]) => `${labels.get(key) ?? key}: ${String(value)}`);
}
