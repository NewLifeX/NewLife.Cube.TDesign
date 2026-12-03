import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildTreeRows, collectTreeKeys, detectTreeField } from '@/utils/tree';

const field = (name: string, typeName = 'Int32'): DataField => ({ name, typeName });

describe('buildTreeRows', () => {
  const rows = [
    { id: 1, parentId: 0, name: '根A' },
    { id: 2, parentId: 1, name: '子A1' },
    { id: 3, parentId: 2, name: '孙A11' },
    { id: 4, parentId: 0, name: '根B' },
  ];

  it('按父字段重建层级且不修改入参', () => {
    const tree = buildTreeRows(rows, 'Id', 'ParentId');
    expect(tree).toHaveLength(2);
    expect(tree[0].name).toBe('根A');
    expect((tree[0] as any).children[0].name).toBe('子A1');
    expect((tree[0] as any).children[0].children[0].name).toBe('孙A11');
    expect((rows[0] as any).children).toBeUndefined();
  });

  it('父键 -1 视为根', () => {
    const tree = buildTreeRows([{ id: 1, parentId: -1 }], 'Id', 'ParentId');
    expect(tree).toHaveLength(1);
  });

  it('父子缺失时作为根保留', () => {
    const tree = buildTreeRows([{ id: 2, parentId: 99 }], 'Id', 'ParentId');
    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe(2);
  });

  it('环导致无根时回退扁平数据', () => {
    const tree = buildTreeRows(
      [
        { id: 1, parentId: 2 },
        { id: 2, parentId: 1 },
      ],
      'Id',
      'ParentId',
    );
    expect(tree).toHaveLength(2);
    expect((tree[0] as any).children).toBeUndefined();
  });

  it('空数据返回空数组', () => {
    expect(buildTreeRows([], 'Id', 'ParentId')).toEqual([]);
  });

  it('收集树节点主键', () => {
    const tree = buildTreeRows(rows, 'Id', 'ParentId');
    expect(collectTreeKeys(tree, 'Id')).toEqual(['1', '2', '3', '4']);
  });
});

describe('detectTreeField', () => {
  it('识别 ParentId 候选字段', () => {
    expect(detectTreeField([field('Id'), field('ParentId')], 'Id')).toBe('ParentId');
    expect(detectTreeField([field('Id'), field('Pid', 'String')], 'Id')).toBe('Pid');
  });

  it('跳过级联父字段与主键自身', () => {
    expect(detectTreeField([field('Id'), { ...field('ParentId'), parentField: 'X' }], 'Id')).toBeUndefined();
    expect(detectTreeField([field('Id')], 'Id')).toBeUndefined();
  });
});
