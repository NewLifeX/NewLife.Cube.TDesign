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
 * 归一权限树响应：`tree` 兜底空数组，`restricted` 只认布尔真值。
 *
 * @param payload 后端 data（`{ tree, restricted }`）
 * @returns 归一后的响应体
 */
export function normalizePermissionTree(payload: unknown): PermissionTreePayload {
  const source = (payload ?? {}) as Record<string, unknown>;
  const tree = Array.isArray(source.tree) ? (source.tree as PermissionNode[]) : [];
  return { tree, restricted: source.restricted === true };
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

/** 批量操作类型：全部权限 / 只读权限 / 清空权限 */
export type PermissionBulkAction = 'all' | 'read' | 'none';

/** 只读权限位：视图/查看（内建位 0x01） */
export const READ_PERMISSION_FLAGS: readonly number[] = [0x01];

/** 是否只读权限位 */
export function isReadPermissionFlag(flag: number): boolean {
  return READ_PERMISSION_FLAGS.includes(flag);
}

/**
 * 一次性切换整个菜单树的权限位（SPA-49r 的「全部 / 只读 / 清空」）。
 *
 * 受限模式（租户管理员，`restricted=true`）下只能改动自己拥有的权限位：
 * 后端已将权限树裁剪为「自己拥有的权限位」，未拥有的位根本不在返回树里、界面不可见，
 * 因此批量操作对返回树内出现的位一律生效即可，不会触碰自己未拥有的权限。
 *
 * @param state 勾选状态
 * @param tree 权限树
 * @param action 批量操作
 * @param restricted 是否受限模式（界面只用于提示，运算规则与后端裁剪一致）
 * @returns 新的勾选状态
 */
export function applyPermissionBulk(
  state: PermissionState,
  tree: PermissionNode[],
  action: PermissionBulkAction,
  restricted = false,
): PermissionState {
  const next: PermissionState = {};
  for (const node of flattenPermissionTree(tree)) {
    const flags = node.flags ?? [];
    next[node.id] = { ...(state[node.id] ?? {}) };
    for (const flag of flags) {
      const readOnly = isReadPermissionFlag(flag.value);
      // 受限模式下「只读」与「清空」只能落到自己拥有的只读位上，非只读位保持不变
      if (restricted && !readOnly) continue;
      if (action === 'all') next[node.id][flag.value] = true;
      else if (action === 'read') next[node.id][flag.value] = readOnly;
      else next[node.id][flag.value] = false;
    }
  }
  return next;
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
