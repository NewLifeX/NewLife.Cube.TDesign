/**
 * 角色权限树纯逻辑：菜单树 × 权限位矩阵的勾选、半选与权限串生成。
 *
 * 后端 `/Admin/Role/PermissionTree` 返回每菜单可用权限位 `flags[{value,name}]`
 * 与当前角色已授权掩码 `granted`；保存为 `资源Id#权限位,资源Id#权限位`。
 * 组件只负责渲染，所有状态运算集中在这里便于单测。
 */

/** 权限位定义 */
export interface PermissionFlag {
  value: number;
  name: string;
}

/** 菜单权限节点 */
export interface PermissionNode {
  id: number;
  name: string;
  displayName?: string;
  flags: PermissionFlag[];
  granted: number;
  children?: PermissionNode[];
}

/** `/Admin/Role/PermissionTree` 响应体 */
export interface PermissionTreePayload {
  /** 菜单权限树 */
  tree: PermissionNode[];
  /** 是否受限模式（租户管理员）：只能改动自己拥有的权限位 */
  restricted: boolean;
}

/**
 * 归一权限树响应：`tree` 兜底空数组；`restricted` 兼容布尔、`'true'`、`1` 等真值。
 *
 * @param payload 后端 data（`{ role, restricted, tree }`）
 * @returns 归一后的响应体
 */
export function normalizePermissionTree(payload: unknown): PermissionTreePayload {
  const source = (payload ?? {}) as Record<string, unknown>;
  const tree = Array.isArray(source.tree) ? (source.tree as PermissionNode[]) : [];
  const raw = source.restricted ?? source.Restricted;
  const restricted =
    raw === true ||
    raw === 1 ||
    (typeof raw === 'string' && ['true', '1', 'yes'].includes(raw.trim().toLowerCase()));
  return { tree, restricted };
}

/** 扁平化后的节点（带层级与父编号） */
export interface FlatPermissionNode extends PermissionNode {
  depth: number;
  parentId: number;
}

/** 勾选状态：菜单编号 → 权限位 → 是否勾选 */
export type PermissionState = Record<number, Record<number, boolean>>;

/**
 * 扁平化权限树（深度优先，保持后端顺序）。
 *
 * @param tree 权限树
 * @param parentId 父编号
 * @param depth 当前层级
 * @returns 扁平节点数组
 */
export function flattenPermissionTree(tree: PermissionNode[], parentId = 0, depth = 0): FlatPermissionNode[] {
  const result: FlatPermissionNode[] = [];
  for (const node of tree ?? []) {
    result.push({ ...node, depth, parentId });
    if (node.children?.length) result.push(...flattenPermissionTree(node.children, node.id, depth + 1));
  }
  return result;
}

/** 汇总所有出现过的权限位（按 value 升序） */
export function collectFlagDefs(tree: PermissionNode[]): PermissionFlag[] {
  const map = new Map<number, string>();
  for (const node of flattenPermissionTree(tree)) {
    for (const flag of node.flags ?? []) {
      if (!map.has(flag.value)) map.set(flag.value, flag.name);
    }
  }
  return Array.from(map.entries())
    .map(([value, name]) => ({ value, name }))
    .sort((a, b) => a.value - b.value);
}

/** 由 granted 掩码初始化勾选状态 */
export function buildPermissionState(tree: PermissionNode[]): PermissionState {
  const state: PermissionState = {};
  for (const node of flattenPermissionTree(tree)) {
    state[node.id] = {};
    for (const flag of node.flags ?? []) state[node.id][flag.value] = (node.granted & flag.value) !== 0;
  }
  return state;
}

/** 某节点的全部后代编号（不含自身） */
export function descendantIds(tree: PermissionNode[], id: number): number[] {
  const rows = flattenPermissionTree(tree);
  const index = rows.findIndex((item) => item.id === id);
  if (index < 0) return [];
  const root = rows[index];
  const result: number[] = [];
  for (let i = index + 1; i < rows.length; i++) {
    if (rows[i].depth <= root.depth) break;
    result.push(rows[i].id);
  }
  return result;
}

/**
 * 勾选/取消某菜单的某个权限位；勾选时同步其所有后代，取消时同步取消。
 *
 * @param state 勾选状态（原地修改并返回新对象）
 * @param tree 权限树
 * @param id 菜单编号
 * @param flag 权限位
 * @param value 是否勾选
 * @returns 新的勾选状态
 */
export function togglePermission(state: PermissionState, tree: PermissionNode[], id: number, flag: number, value: boolean): PermissionState {
  const next: PermissionState = { ...state, [id]: { ...(state[id] ?? {}), [flag]: value } };
  for (const child of descendantIds(tree, id)) {
    next[child] = { ...(next[child] ?? {}), [flag]: value };
  }
  return next;
}

/**
 * 判断某菜单的权限位是否半选：自身勾选但存在后代未勾选，或后代部分勾选。
 *
 * @param state 勾选状态
 * @param tree 权限树
 * @param id 菜单编号
 * @param flag 权限位
 * @returns 是否半选
 */
export function isPermissionIndeterminate(state: PermissionState, tree: PermissionNode[], id: number, flag: number): boolean {
  const children = descendantIds(tree, id);
  if (!children.length) return false;
  const values = children.map((child) => !!state[child]?.[flag]);
  const some = values.some(Boolean);
  const all = values.every(Boolean);
  const self = !!state[id]?.[flag];
  return (self && !all) || (some && !all) || (!self && some);
}

/**
 * 生成保存用的权限串。
 *
 * @param state 勾选状态
 * @returns `1#3,2#8` 形式的权限串；全空返回空串
 */
export function buildPermissionString(state: PermissionState): string {
  const parts: string[] = [];
  for (const [id, flags] of Object.entries(state)) {
    const value = Object.entries(flags)
      .filter(([, on]) => on)
      .reduce((sum, [flag]) => sum + Number(flag), 0);
    if (value > 0) parts.push(`${id}#${value}`);
  }
  return parts.join(',');
}

/**
 * 按某权限位整列勾选/取消。
 *
 * @param state 勾选状态
 * @param tree 权限树
 * @param flag 权限位
 * @param value 是否勾选
 * @returns 新的勾选状态
 */
export function toggleFlagColumn(state: PermissionState, tree: PermissionNode[], flag: number, value: boolean): PermissionState {
  const next: PermissionState = {};
  for (const node of flattenPermissionTree(tree)) {
    next[node.id] = { ...(state[node.id] ?? {}) };
    if ((node.flags ?? []).some((item) => item.value === flag)) next[node.id][flag] = value;
  }
  return next;
}

/**
 * 批量操作类型：全部权限 / 只读权限 / 清空权限
 *
 * 由权限位掩码推导，与后端 PermissionFlags 一致：0x01 视图/查看、0x02 新增、0x04 编辑、0x08 删除等。
 */
export type PermissionBulkAction = 'all' | 'read' | 'none';

/** 只读权限位：视图/查看（内建位 0x01） */
export const READ_PERMISSION_FLAGS: readonly number[] = [0x01];

/** 非只读权限位：新增/编辑/删除等写操作（内建位 0x02 / 0x04 / 0x08） */
export const WRITE_PERMISSION_FLAGS: readonly number[] = [0x02, 0x04, 0x08];

/** 权限位掩码是否落在只读位 */
export function isReadPermissionFlag(flag: number): boolean {
  return READ_PERMISSION_FLAGS.includes(flag);
}

/** 把勾选状态压缩为「菜单编号 → 权限位掩码」 */
export function stateToMasks(state: PermissionState): Record<number, number> {
  const masks: Record<number, number> = {};
  for (const [id, flags] of Object.entries(state)) {
    let mask = 0;
    for (const [flag, on] of Object.entries(flags)) if (on) mask |= Number(flag);
    if (mask > 0) masks[Number(id)] = mask;
  }
  return masks;
}

/**
 * 受限模式下的批量操作语义：按「当前 mask 与 owned 求交」合并。
 *
 * 受限（租户管理员）时只能授予自己拥有的权限位，也不能收回自己未拥有但系统管理员授予的位：
 * - 全部权限：owned 位置 1，own 之外的位保持当前值；
 * - 只读权限：owned 中的只读位置 1、owned 中的写位置 0，未拥有的位保持当前值；
 * - 清空权限：owned 位全部置 0，未拥有的位保持当前值。
 * 非受限模式不受 owned 约束（owned 可传 undefined）。
 *
 * @param current 当前勾选状态（来自角色 granted 掩码）
 * @param tree 权限树
 * @param action 批量操作
 * @param owned 当前用户拥有的权限位掩码（受限模式必传；缺省视为无限制）
 * @returns 新的勾选状态
 */
export function applyPermissionBulk(
  current: PermissionState,
  tree: PermissionNode[],
  action: PermissionBulkAction,
  owned?: Record<number, number> | null,
): PermissionState {
  const restricted = !!owned;
  const next: PermissionState = {};
  for (const node of flattenPermissionTree(tree)) {
    const flags = node.flags ?? [];
    const ownMask = owned?.[node.id] ?? 0;
    next[node.id] = { ...(current[node.id] ?? {}) };
    for (const flag of flags) {
      const canChange = !restricted || (ownMask & flag.value) !== 0;
      // 未拥有的位在受限模式下一律保持当前值（不授予、也不收回）
      if (!canChange) continue;
      if (action === 'all') next[node.id][flag.value] = true;
      else if (action === 'read') next[node.id][flag.value] = isReadPermissionFlag(flag.value);
      else next[node.id][flag.value] = false;
    }
  }
  return next;
}

/**
 * 受限模式下的 owned 掩码：后端在受限模式已把每菜单的 flags 裁剪为「当前用户拥有的权限位」，
 * 因此把返回树里出现的位按菜单聚合成掩码即可；非受限模式返回 null（不约束批量操作）。
 *
 * @param tree 权限树
 * @returns 菜单编号 → owned 掩码；任意菜单都无可用位时返回 null
 */
export function collectOwnedMasks(tree: PermissionNode[]): Record<number, number> | null {
  const masks: Record<number, number> = {};
  let any = false;
  for (const node of flattenPermissionTree(tree)) {
    let mask = 0;
    for (const flag of node.flags ?? []) mask |= flag.value;
    masks[node.id] = mask;
    if (mask > 0) any = true;
  }
  return any ? masks : null;
}

/**
 * 勾选状态的数量统计（用于弹窗提示与测试断言）。
 *
 * @param state 勾选状态
 * @returns 已勾选的 (菜单, 权限位) 对数量
 */
export function countGranted(state: PermissionState): number {
  let total = 0;
  for (const flags of Object.values(state)) {
    for (const on of Object.values(flags)) if (on) total++;
  }
  return total;
}
