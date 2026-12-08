import { describe, expect, it } from 'vitest';
import {
  applyPermissionBulk,
  buildPermissionString,
  buildPermissionState,
  countGranted,
  normalizePermissionTree,
  type PermissionNode,
} from '@/utils/permission';

const tree: PermissionNode[] = [
  {
    id: 1,
    name: '系统',
    granted: 0,
    flags: [
      { value: 1, name: '查看' },
      { value: 2, name: '新增' },
      { value: 4, name: '编辑' },
    ],
    children: [
      { id: 2, name: '用户', granted: 0, flags: [{ value: 1, name: '查看' }, { value: 2, name: '新增' }] },
    ],
  },
];

describe('权限整菜单快捷操作', () => {
  it('全部权限 → 所有位勾选', () => {
    const state = applyPermissionBulk({}, tree, 'all');
    expect(countGranted(state)).toBe(5);
    expect(buildPermissionString(state)).toBe('1#7,2#3');
  });

  it('只读权限 → 仅保留查看位', () => {
    const granted = buildPermissionState([{ ...tree[0], granted: 7 }]);
    const state = applyPermissionBulk(granted, [tree[0]], 'read');
    expect(state[1]).toEqual({ 1: true, 2: false, 4: false });
  });

  it('清空权限 → 全部取消', () => {
    const state = applyPermissionBulk(buildPermissionState(tree), tree, 'none');
    expect(countGranted(state)).toBe(0);
    expect(buildPermissionString(state)).toBe('');
  });

  it('受限模式只改动只读位，非只读位保持原样', () => {
    const granted = buildPermissionState([{ ...tree[0], granted: 2 }]);
    const state = applyPermissionBulk(granted, [tree[0]], 'all', true);
    expect(state[1][1]).toBe(true);
    // 非只读位未被批量操作改写
    expect(state[1][2]).toBe(true);
    expect(state[1][4]).toBe(false);
  });
});

describe('权限树响应归一', () => {
  it('restricted 只认布尔真值，tree 兜底空数组', () => {
    expect(normalizePermissionTree({ tree, restricted: true })).toEqual({ tree, restricted: true });
    expect(normalizePermissionTree({ tree, restricted: 'yes' })).toEqual({ tree, restricted: false });
    expect(normalizePermissionTree(null)).toEqual({ tree: [], restricted: false });
  });
});
