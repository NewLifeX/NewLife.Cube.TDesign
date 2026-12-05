import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { isKeywordField, isUserField } from '@/utils/search';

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
});
