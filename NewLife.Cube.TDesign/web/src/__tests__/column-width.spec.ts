import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { resolveColumnWidthConfig, widthRangeStyle } from '@/utils/columnWidth';

const field = (patch: Record<string, unknown>): DataField => ({ name: 'Value', typeName: 'String', ...(patch as Partial<DataField>) });

describe('列宽最小最大自适应', () => {
  it('声明区间 → auto 列宽，起点为 minWidth', () => {
    const config = resolveColumnWidthConfig(field({ minWidth: 140, columnMaxWidth: 320 }), 100);
    expect(config).toEqual({ width: 140, adaptive: true, fixed: false, declared: true });
  });

  it('区间相等等价固定宽度', () => {
    const config = resolveColumnWidthConfig(field({ minWidth: 160, columnMaxWidth: 160 }), undefined);
    expect(config.width).toBe(160);
    expect(config.adaptive).toBe(false);
    expect(config.fixed).toBe(true);
  });

  it('未声明区间保持原宽度', () => {
    expect(resolveColumnWidthConfig(field({}), 120)).toEqual({ width: 120, adaptive: false, fixed: true, declared: false });
    expect(resolveColumnWidthConfig(field({}), undefined)).toEqual({ width: undefined, adaptive: false, fixed: false, declared: false });
  });

  it('stats 行样式与区间一致', () => {
    expect(widthRangeStyle(field({ MinWidth: 120, ColumnMaxWidth: 240 }))).toEqual({ minWidth: '120px', maxWidth: '240px' });
    expect(widthRangeStyle(field({}))).toEqual({});
  });
});
