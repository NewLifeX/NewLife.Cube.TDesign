import { describe, expect, it } from 'vitest';
import type { PermissionNode } from '@/utils/permission';
import {
  buildPermissionState,
  buildPermissionString,
  collectFlagDefs,
  descendantIds,
  flattenPermissionTree,
  isPermissionIndeterminate,
  toggleFlagColumn,
  togglePermission,
} from '@/utils/permission';

const tree: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    granted: 3,
    flags: [
      { value: 1, name: '查看' },
      { value: 2, name: '新增' },
      { value: 4, name: '编辑' },
    ],
    children: [
      { id: 2, name: 'User', granted: 1, flags: [{ value: 1, name: '查看' }, { value: 2, name: '新增' }] },
      { id: 3, name: 'Role', granted: 0, flags: [{ value: 1, name: '查看' }] },
    ],
  },
  {
    id: 4,
    name: 'Log',
    granted: 1,
    flags: [{ value: 1, name: '查看' }, { value: 8, name: '删除' }],
  },
];

describe('角色权限树', () => {
  it('扁平化保留层级与父编号', () => {
    const rows = flattenPermissionTree(tree);
    expect(rows.map((row) => [row.id, row.depth, row.parentId])).toEqual([
      [1, 0, 0],
      [2, 1, 1],
      [3, 1, 1],
      [4, 0, 0],
    ]);
    expect(descendantIds(tree, 1)).toEqual([2, 3]);
    expect(descendantIds(tree, 2)).toEqual([]);
  });

  it('汇总权限位定义', () => {
    expect(collectFlagDefs(tree).map((flag) => flag.value)).toEqual([1, 2, 4, 8]);
  });

  it('按 granted 初始化勾选', () => {
    const state = buildPermissionState(tree);
    expect(state[1]).toEqual({ 1: true, 2: true, 4: false });
    expect(state[2]).toEqual({ 1: true, 2: false });
    expect(state[4]).toEqual({ 1: true, 8: false });
  });

  it('勾选父级同步后代，半选可识别', () => {
    let state = buildPermissionState(tree);
    expect(isPermissionIndeterminate(state, tree, 1, 1)).toBe(true);
    state = togglePermission(state, tree, 1, 1, true);
    expect(state[2][1]).toBe(true);
    expect(state[3][1]).toBe(true);
    expect(isPermissionIndeterminate(state, tree, 1, 1)).toBe(false);
    state = togglePermission(state, tree, 3, 1, false);
    expect(isPermissionIndeterminate(state, tree, 1, 1)).toBe(true);
  });

  it('生成权限串并支持整列勾选', () => {
    let state = buildPermissionState(tree);
    expect(buildPermissionString(state)).toBe('1#3,2#1,4#1');
    state = toggleFlagColumn(state, tree, 4, true);
    expect(buildPermissionString(state)).toBe('1#7,2#1,4#1');
    state = toggleFlagColumn(state, tree, 1, false);
    expect(buildPermissionString(state)).toBe('1#6');
  });

  it('空状态返回空串', () => {
    expect(buildPermissionString({})).toBe('');
  });
});
