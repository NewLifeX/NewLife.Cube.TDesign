/**
 * 字段元数据的容错读取（SPA-20r / SPA-21s）。
 *
 * 后端 /meta 对属性名的序列化口径可能是 camelCase（`mapProvider`）也可能是 PascalCase
 * （`MapProvider`，不同序列化配置或历史版本），且嵌套对象同理。这里统一按大小写不敏感读取，
 * 避免元数据口径变化导致关联字段退化成数字区间、列宽声明失效。
 *
 * 关联表信息（/meta.search 的 mapProvider）：
 * `{ entity, key, display, table }`，entity 为实体类型名（如 User / Tenant），
 * key 为关联键字段名，display 为关联表主显示字段名，table 为表名（用于推导接口地址）。
 */
import type { DataField } from '@newlifex/cube';

import { buildMapSearchRequest, isUserProvider as isUserProviderShared, resolveWidthRange as resolveWidthRangeShared, toMapOption as toMapOptionShared } from '@newlifex/cube';

/** 关联表信息（后端 `mapProvider`），字段均可缺省 */
export interface MapProviderMeta {
  /** 实体名，如 User / Tenant / Department */
  entity?: string;
  /** 关联键字段名 */
  key?: string;
  /** 关联表主显示字段名 */
  display?: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
}

/**
 * 按名称读取属性，兼容 PascalCase / camelCase / Map。
 *
 * @param source 对象或 Map；空值原样返回 undefined
 * @param name 属性名（任意大小写）
 * @returns 命中的值；未命中返回 undefined
 */
export function readMeta(source: unknown, name: string): unknown {
  if (!source || typeof source !== 'object') return undefined;
  if (source instanceof Map) {
    for (const [key, value] of source.entries()) {
      if (String(key).toLowerCase() === name.toLowerCase()) return value;
    }
    return undefined;
  }
  const record = source as Record<string, unknown>;
  if (name in record) return record[name];
  const key = Object.keys(record).find((item) => item.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : record[key];
}

/**
 * 把任意值归一为正数（像素/数量），非法值返回 undefined。
 *
 * @param value 原始值（数字或数字串）
 * @returns 正数；非正数、NaN、布尔与空值返回 undefined
 */
export function toPositiveNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') return undefined;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/**
 * 生成显示文本：取第一个非空字符串字段。
 *
 * @param row 数据行
 * @param names 候选字段名（按优先级，大小写不敏感）
 * @returns 显示文本；全部为空时返回空串
 */
export function firstText(row: Record<string, unknown> | null | undefined, names: string[]): string {
  if (!row) return '';
  for (const name of names) {
    const value = readMeta(row, name);
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value).trim();
  }
  return '';
}

/**
 * 读取关联表信息；不是关联字段或缺少 entity 时返回 null。
 *
 * @param field 字段元数据
 * @returns 归一后的 mapProvider，或 null
 */
export function mapProviderOf(field: DataField | null | undefined): MapProviderMeta | null {
  if (!field) return null;
  const raw = readMeta(field, 'mapProvider');
  if (!raw || typeof raw !== 'object') return null;

  const entity = String(readMeta(raw, 'entity') ?? '').trim();
  if (!entity) return null;

  const meta: MapProviderMeta = { entity };
  const key = readMeta(raw, 'key');
  const display = readMeta(raw, 'display');
  const table = readMeta(raw, 'table');
  if (key !== undefined && key !== null && String(key).trim()) meta.key = String(key).trim();
  if (display !== undefined && display !== null && String(display).trim()) meta.display = String(display).trim();
  if (table !== undefined && table !== null && String(table).trim()) meta.table = String(table).trim();
  return meta;
}

/** 字段是否映射到关联表（`mapField` 存在） */
export function hasMapField(field: DataField | null | undefined): boolean {
  return !!field && !!String(readMeta(field, 'mapField') ?? '').trim();
}

/** 字段是否有本地数据源选项 */
export function hasFieldDataSource(field: DataField | null | undefined): boolean {
  if (!field) return false;
  const ds = readMeta(field, 'dataSource');
  if (ds instanceof Map) return ds.size > 0;
  return !!ds && typeof ds === 'object' && Object.keys(ds as Record<string, unknown>).length > 0;
}

/** 数值类型名（小写） */
const NUMERIC_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64',
  'byte', 'sbyte', 'single', 'double', 'decimal', 'float',
]);

/** 是否数值字段（按 typeName / mapTypeName 判定） */
export function isNumericField(field: DataField | null | undefined): boolean {
  if (!field) return false;
  const type = String(readMeta(field, 'typeName') ?? '').trim().toLowerCase();
  if (NUMERIC_TYPES.has(type)) return true;
  const mapType = String(readMeta(field, 'mapTypeName') ?? '').trim().toLowerCase();
  return NUMERIC_TYPES.has(mapType);
}

/**
 * 是否为「无数据源、无映射的纯数值搜索列」——按 SPA-20r 约定不渲染该搜索项。
 *
 * @param field 搜索项元数据
 * @returns 应整项隐藏时返回 true
 */
export function isBareNumericSearchField(field: DataField | null | undefined): boolean {
  if (!field) return false;
  if (hasFieldDataSource(field)) return false;
  if (String(readMeta(field, 'lovCode') ?? '').trim()) return false;
  if (mapProviderOf(field)) return false;
  // 地区、用户、富文本等显式 ItemType 自带专用搜索控件，不属于「纯数值列」。
  // 只有真正的数值型 itemType 才继续按裸数值隐藏，避免 area3 等被误伤。
  const itemType = String(readMeta(field, 'itemType') ?? '').trim().toLowerCase();
  if (itemType && !/^(number|numeric|integer|int|int32|int64|decimal|double|float|money|percent|rate|amount)$/.test(itemType)) {
    return false;
  }
  return isNumericField(field);
}

/**
 * 是否为「映射到关联表、但后端未下发数据源」的搜索列——需要远程模糊搜索。
 *
 * @param field 搜索项元数据
 * @returns 需要远程检索时返回 true
 */
export function isRemoteMapSearchField(field: DataField | null | undefined): boolean {
  if (!field) return false;
  if (hasFieldDataSource(field)) return false;
  if (String(readMeta(field, 'lovCode') ?? '').trim()) return false;
  if (!hasMapField(field)) return false;
  return !!mapProviderOf(field);
}

/**
 * 关联表列表接口地址：用户走服务接口 `/Cube/UserSearch`，其余走实体列表端点。
 *
 * 区域按后端下发的 `mapProvider.area` 拼 `/api/{area}/{entity}`，缺失时回退 Admin。
 *
 * @param provider 关联表信息
 * @returns 检索接口地址；无 entity 时返回空串
 */
export function providerSearchPath(provider: MapProviderMeta | null | undefined): string {
  if (!String(provider?.entity ?? '').trim()) return '';
  return buildMapSearchRequest(provider as never, '').url;
}

/**
 * 关联表是否用户（走专用模糊检索接口）。
 *
 * 判定已上收到 `@newlifex/cube`；本皮肤额外把历史写法 `UserEntity` 也算用户表。
 *
 * @param provider 关联表信息
 * @returns 用户实体返回 true
 */
export function isUserProvider(provider: MapProviderMeta | null | undefined): boolean {
  if (String(provider?.entity ?? '').trim().toLowerCase() === 'userentity') return true;
  return isUserProviderShared(provider);
}

/**
 * 生成关联行下拉选项。
 *
 * 键与显示字段的归一走共享包；本皮肤额外认 `code` 作为显示字段兜底。
 *
 * @param row 数据行
 * @param provider 关联表信息
 * @returns `{ value, label }`；关联键缺失时返回 null
 */
export function mapProviderOption(
  row: Record<string, unknown>,
  provider: MapProviderMeta | null | undefined,
): { value: number | string; label: string } | null {
  if (!row || typeof row !== 'object') return null;

  // 搜索项提交的是「显示名」而不是主键：后端按显示名列做模糊匹配，提交主键会退化成精确等值
  const display =
    (provider?.display ? firstText(row, [provider.display]) : '') ||
    firstText(row, ['displayName', 'name', 'code']);
  if (display) return { value: display, label: display };

  // 显示名缺失时退回关联键，至少保证可选
  const one = toMapOptionShared(provider as never, row);
  return one ? { value: one.value, label: one.label } : null;
}

/**
 * 列宽区间（SPA-21s）。
 *
 * 区间归一已上收到 `@newlifex/cube`：单端补齐默认上下限、写反自动交换。
 * 这里保留本皮肤的历史导出名。
 *
 * @param field 列表字段元数据
 * @returns 归一后的区间；未声明时返回 null
 */
export function resolveWidthRange(field: DataField | null | undefined): { min?: number; max?: number } | null {
  if (!field) return null;
  const range = resolveWidthRangeShared(field);
  return range ? { min: range.min, max: range.max } : null;
}
