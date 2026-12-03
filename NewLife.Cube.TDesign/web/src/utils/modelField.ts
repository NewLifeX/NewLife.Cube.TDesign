/**
 * 服务端字段名大小写兼容访问。
 *
 * 约定：同一接口内仅大小写不同的同名字段含义相同，取值时先按字段名精确匹配，
 * 找不到再按大小写不敏感匹配。
 */

/** 字段元数据中兼容访问需要的部分，避免工具函数依赖 UI 框架类型 */
export interface ModelFieldLike {
  /** 字段名 */
  name: string;
  /** 映射字段：存在时优先从该关联键读写 */
  mapField?: string;
}

const hasOwn = (model: Record<string, unknown>, key: string) => Object.prototype.hasOwnProperty.call(model, key);

/**
 * 定位模型中实际存在的键：精确匹配优先，其次大小写不敏感匹配
 * @param model 模型对象（列表行、表单值等）
 * @param name 期望的字段名
 * @returns 实际键名；模型中没有对应字段时返回 undefined
 */
export function findModelKey(model: object | null | undefined, name: string): string | undefined {
  if (!model || !name) return undefined;
  const record = model as Record<string, unknown>;
  if (hasOwn(record, name)) return name;

  const lower = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === lower) return key;
  }
  return undefined;
}

/**
 * 读取字段值：先精确匹配字段名，找不到再按大小写不敏感匹配
 * @param model 模型对象
 * @param name 字段名
 * @returns 字段值；未找到时返回 undefined
 */
export function readFieldValue<T = unknown>(model: object | null | undefined, name: string): T | undefined {
  const key = findModelKey(model, name);
  if (!model || key === undefined) return undefined;
  return (model as Record<string, unknown>)[key] as T;
}

/**
 * 字段在模型中的读写键：映射字段优先取关联键，键名同样先精确匹配再大小写不敏感匹配
 * @param field 字段元数据
 * @param model 模型对象
 * @returns 实际键名；模型中没有该键时返回字段元数据里的原始名称
 */
export function resolveFieldModelKey(field: ModelFieldLike, model?: object | null): string {
  const name = field.mapField || field.name;
  return findModelKey(model, name) ?? name;
}

/**
 * 读取行主键：以 Id 字段为准，先精确匹配，找不到再大小写不敏感匹配
 * @param row 数据行
 * @returns 主键值；未找到时返回 undefined
 */
export function readRowId(row: object | null | undefined): string | number | undefined {
  const value = readFieldValue<string | number>(row, 'Id');
  return value == null ? undefined : value;
}

/**
 * 表格行主键列名：按行数据实际返回的 Id 键名定位，未命中时回退 id
 * @param rows 列表行数据
 * @returns 供表格 row-key 使用的键名
 */
export function resolveRowKeyName(rows?: object[] | null): string {
  const first = rows?.[0];
  return (first && findModelKey(first, 'Id')) || 'id';
}
