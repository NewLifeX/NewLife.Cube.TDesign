/**
 * 列设置（显隐 / 顺序）本地持久化。
 *
 * 保存到 localStorage，按页面路径隔离；格式：
 * `{ hidden: string[], order: string[] }`，字段名大小写不敏感。
 */
import type { DataField } from '@newlifex/cube';

/** 列偏好 */
export interface ColumnPrefs {
  /** 隐藏的列（字段名） */
  hidden: string[];
  /** 列顺序（字段名） */
  order: string[];
  /** 固定列：字段名 → left/right */
  fixed?: Record<string, 'left' | 'right'>;
}

const STORAGE_PREFIX = 'cube.tdesign.columns.';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取列偏好；无记录返回空偏好 */
export function loadColumnPrefs(path: string): ColumnPrefs {
  const store = storage();
  if (!store || !path) return { hidden: [], order: [] };
  try {
    const raw = store.getItem(STORAGE_PREFIX + path);
    if (!raw) return { hidden: [], order: [] };
    const parsed = JSON.parse(raw) as Partial<ColumnPrefs>;
    const fixed: Record<string, 'left' | 'right'> = {};
    if (parsed.fixed && typeof parsed.fixed === 'object') {
      for (const [key, value] of Object.entries(parsed.fixed)) {
        if (value === 'left' || value === 'right') fixed[key] = value;
      }
    }
    return {
      hidden: Array.isArray(parsed.hidden) ? parsed.hidden.map(String) : [],
      order: Array.isArray(parsed.order) ? parsed.order.map(String) : [],
      ...(Object.keys(fixed).length ? { fixed } : {}),
    };
  } catch {
    return { hidden: [], order: [] };
  }
}

/** 保存列偏好 */
export function saveColumnPrefs(path: string, prefs: ColumnPrefs): void {
  const store = storage();
  if (!store || !path) return;
  try {
    store.setItem(STORAGE_PREFIX + path, JSON.stringify(prefs));
  } catch {
    /* 存储不可用时忽略 */
  }
}

/** 清除列偏好 */
export function clearColumnPrefs(path: string): void {
  const store = storage();
  if (!store || !path) return;
  try {
    store.removeItem(STORAGE_PREFIX + path);
  } catch {
    /* ignore */
  }
}

/**
 * 应用列偏好：先按 order 排序，再按 hidden 设置 visible。
 *
 * @param fields 原始字段
 * @param prefs 列偏好
 * @returns 新数组
 */
export function applyColumnPrefs(fields: DataField[], prefs: ColumnPrefs): DataField[] {
  if (!fields.length) return [];
  const lower = (text: string) => text.toLowerCase();
  const hidden = new Set((prefs.hidden ?? []).map(lower));

  let result: DataField[] = fields.map((field) => ({
    ...field,
    visible: field.visible === false ? false : !hidden.has(lower(field.name)),
    fixed: (prefs.fixed ?? {})[field.name] ?? (prefs.fixed ?? {})[lower(field.name)] ?? field.fixed,
  }));

  if (prefs.order?.length) {
    const byName = new Map(result.map((field) => [lower(field.name), field]));
    const ordered: DataField[] = [];
    for (const name of prefs.order) {
      const field = byName.get(lower(name));
      if (!field) continue;
      ordered.push(field);
      byName.delete(lower(name));
    }
    for (const field of result) {
      if (byName.has(lower(field.name))) ordered.push(field);
    }
    result = ordered;
  }
  return result;
}

/** 由字段列表与隐藏集合构建偏好 */
export function buildColumnPrefs(fields: DataField[], hiddenNames: string[]): ColumnPrefs {
  const hidden = new Set(hiddenNames.map((name) => name.toLowerCase()));
  const fixed: Record<string, 'left' | 'right'> = {};
  for (const field of fields) {
    if (field.fixed === 'left' || field.fixed === 'right') fixed[field.name] = field.fixed;
  }
  return {
    hidden: fields.filter((field) => hidden.has(field.name.toLowerCase())).map((field) => field.name),
    order: fields.map((field) => field.name),
    fixed,
  };
}

/** 默认可见字段（列表字段中 visible !== false） */
export function visibleFields(fields: DataField[]): DataField[] {
  return fields.filter((field) => field.visible !== false);
}
