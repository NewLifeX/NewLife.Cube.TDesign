import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { isKeywordField, isUserField, visibleSearchFields } from '@/utils/search';

describe('搜索字段识别', () => {
  it('kind=keyword 或字段名 q 识别为关键字框', () => {
    expect(isKeywordField({ name: 'q', kind: 'keyword' } as DataField)).toBe(true);
    expect(isKeywordField({ name: 'Q' } as DataField)).toBe(true);
    expect(isKeywordField({ name: 'Name' } as DataField)).toBe(false);
  });

  it('itemType=user 识别为大基数关联', () => {
    expect(isUserField({ name: 'UserId', itemType: 'user' } as DataField)).toBe(true);
    expect(isUserField({ name: 'UserId' } as DataField)).toBe(false);
  });

  it('itemType=user 的关联列参与筛选，不按裸数值列隐藏', () => {
    const userId = { name: 'UserId', typeName: 'Int32', itemType: 'user' } as DataField;
    const count = { name: 'Count', typeName: 'Int32' } as DataField;
    expect(visibleSearchFields([userId, count]).map((field) => field.name)).toEqual(['UserId']);
  });

  it('itemType=area3 的数值列参与筛选，不按裸数值列隐藏', () => {
    const area = { name: 'AreaId', typeName: 'Int32', itemType: 'area3' } as DataField;
    const count = { name: 'Count', typeName: 'Int32' } as DataField;
    expect(visibleSearchFields([area, count]).map((field) => field.name)).toEqual(['AreaId']);
  });
});
