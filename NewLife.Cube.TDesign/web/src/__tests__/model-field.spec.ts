// 字段名大小写兼容访问单测：精确匹配优先，其次大小写不敏感匹配
import { describe, expect, it } from 'vitest';
import { findModelKey, readFieldValue, readRowId, resolveFieldModelKey, resolveRowKeyName } from '@/utils/modelField';

describe('字段名大小写兼容访问', () => {
  it('模型同时存在多个大小写变体时，精确匹配优先', () => {
    const row = { UserId: 1, userId: 2, userID: 3 };

    expect(findModelKey(row, 'UserId')).toBe('UserId');
    expect(readFieldValue(row, 'UserId')).toBe(1);
    expect(readFieldValue(row, 'userId')).toBe(2);
    expect(readFieldValue(row, 'userID')).toBe(3);
  });

  it('没有精确匹配时，按大小写不敏感匹配取值', () => {
    expect(readFieldValue({ userid: 7 }, 'UserId')).toBe(7);
    expect(readFieldValue({ userID: 8 }, 'UserId')).toBe(8);
    expect(readFieldValue({ USERID: 9 }, 'UserId')).toBe(9);
  });

  it('模型中没有对应字段时返回 undefined', () => {
    expect(findModelKey({ name: 'a' }, 'UserId')).toBeUndefined();
    expect(readFieldValue({ name: 'a' }, 'UserId')).toBeUndefined();
    expect(readFieldValue(null, 'UserId')).toBeUndefined();
  });

  it('映射字段优先取关联键，同样兼容大小写', () => {
    const field = { name: 'RoleName', mapField: 'RoleId' };

    expect(resolveFieldModelKey(field, { roleid: 3 })).toBe('roleid');
    expect(resolveFieldModelKey(field, { RoleId: 3 })).toBe('RoleId');
    expect(resolveFieldModelKey(field, {})).toBe('RoleId');
    expect(resolveFieldModelKey({ name: 'Name' }, { name: 'x' })).toBe('name');
  });

  it('主键读取兼容 Id/id/ID，未命中返回 undefined', () => {
    expect(readRowId({ Id: 1 })).toBe(1);
    expect(readRowId({ id: 2 })).toBe(2);
    expect(readRowId({ ID: 3 })).toBe(3);
    expect(readRowId({ Id: 0 })).toBe(0);
    expect(readRowId({ name: 'a' })).toBeUndefined();
  });

  it('表格行主键列名按首行实际键名定位', () => {
    expect(resolveRowKeyName([{ Id: 1 }])).toBe('Id');
    expect(resolveRowKeyName([{ id: 1 }])).toBe('id');
    expect(resolveRowKeyName([{ ID: 1 }])).toBe('ID');
    expect(resolveRowKeyName([])).toBe('id');
    expect(resolveRowKeyName(undefined)).toBe('id');
  });
});
