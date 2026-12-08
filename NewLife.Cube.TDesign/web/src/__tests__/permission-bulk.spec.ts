import { describe, expect, it } from 'vitest';
import {
  applyPermissionBulk,
  buildPermissionString,
  buildPermissionState,
  collectOwnedMasks,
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

  it('受限模式：批量按钮只覆盖自有位，未拥有的位保持当前值', () => {
    // 当前角色已有「新增」；当前用户只拥有「查看」+「编辑」，不拥有「新增」
    const granted = buildPermissionState([{ ...tree[0], granted: 2 }]);
    const owned = { 1: 1 | 4 };
    const state = applyPermissionBulk(granted, [tree[0]], 'all', owned);
    expect(state[1][1]).toBe(true);
    // 自有位被授予
    expect(state[1][4]).toBe(true);
    // 未拥有的「新增」保持原值（不授予）
    expect(state[1][2]).toBe(true);

    // 「清空」也不能收回未拥有的位
    const cleared = applyPermissionBulk(granted, [tree[0]], 'none', owned);
    expect(cleared[1][1]).toBe(false);
    expect(cleared[1][4]).toBe(false);
    expect(cleared[1][2]).toBe(true);
  });

  it('受限模式的 owned 掩码来自返回树里出现的权限位', () => {
    expect(collectOwnedMasks(tree)).toEqual({ 1: 7, 2: 3 });
    expect(collectOwnedMasks([{ id: 9, name: '空', granted: 0, flags: [] }])).toBeNull();
  });
});

describe('权限树响应归一', () => {
  it('restricted 兼容布尔、字符串与数字真值', () => {
    const payload = (raw: unknown) => normalizePermissionTree({ tree, restricted: raw });
    expect(payload(true).restricted).toBe(true);
    expect(payload('true').restricted).toBe(true);
    expect(payload(1).restricted).toBe(true);
    expect(normalizePermissionTree({ tree, Restricted: 'TRUE' }).restricted).toBe(true);
    expect(payload('yes').restricted).toBe(true);
    expect(payload('no').restricted).toBe(false);
    expect(payload(0).restricted).toBe(false);
    expect(normalizePermissionTree(null)).toEqual({ tree: [], restricted: false });
  });
});
