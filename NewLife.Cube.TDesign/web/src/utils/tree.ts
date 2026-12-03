/**
 * 树形列表：后端返回扁平行集，前端按自引用父字段重建层级。
 *
 * 父键为空、0、-1 或找不到父行视为根；出现环导致无根时回退扁平数据，保证数据可见。
 */
import type { DataField } from '@newlifex/cube';
import { getFieldValue } from '@newlifex/cube';

function normalizeKey(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

/**
 * 扁平行集 → 树形行集（不修改入参，返回浅拷贝节点）。
 *
 * @param rows 扁平行集
 * @param keyField 主键字段名
 * @param parentField 父字段名
 * @returns 树形行集
 */
export function buildTreeRows(
  rows: Record<string, unknown>[],
  keyField: string,
  parentField: string,
): Record<string, unknown>[] {
  if (!rows.length) return [];

  const nodes = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const key = normalizeKey(getFieldValue(row, keyField));
    if (!nodes.has(key)) nodes.set(key, { ...row });
  }

  const roots: Record<string, unknown>[] = [];
  for (const node of nodes.values()) {
    const parentKey = normalizeKey(getFieldValue(node, parentField));
    const isRootKey = !parentKey || parentKey === '0' || parentKey === '-1';
    const parent = isRootKey ? undefined : nodes.get(parentKey);
    if (parent && parent !== node) {
      const holder = parent as { children?: Record<string, unknown>[] };
      (holder.children ??= []).push(node);
    } else {
      roots.push(node);
    }
  }

  return roots.length ? roots : rows;
}

/** 视为树形父字段的候选名 */
const TREE_PARENT_NAMES = ['parentid', 'parent', 'parentkey', 'pid'];

/**
 * 自动识别树形父字段。
 *
 * @param fields 列表字段
 * @param keyField 主键字段名
 * @returns 父字段名；无候选返回 undefined
 */
export function detectTreeField(fields: DataField[], keyField: string): string | undefined {
  const key = (keyField ?? '').toLowerCase();
  for (const candidate of TREE_PARENT_NAMES) {
    const hit = fields.find((field) => (field.name ?? '').toLowerCase() === candidate);
    if (!hit) continue;
    if (hit.parentField) continue;
    if ((hit.name ?? '').toLowerCase() === key) continue;
    const typeName = hit.typeName ?? '';
    if (!typeName || /^(Int32|Int64|String|Guid)$/i.test(typeName)) return hit.name;
  }
  return undefined;
}

/** 树形行转选中键（用于展开行） */
export function collectTreeKeys(rows: Record<string, unknown>[], keyField: string): string[] {
  const keys: string[] = [];
  const walk = (nodes: Record<string, unknown>[]) => {
    for (const node of nodes) {
      keys.push(normalizeKey(getFieldValue(node, keyField)));
      const children = (node as { children?: Record<string, unknown>[] }).children;
      if (children?.length) walk(children);
    }
  };
  walk(rows);
  return keys;
}
