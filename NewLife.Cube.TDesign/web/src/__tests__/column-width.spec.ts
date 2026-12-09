import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { buildColumnRangeCss, resolveColumnWidthConfig, widthRangeStyle } from '@/utils/columnWidth';

const field = (patch: Record<string, unknown>): DataField => ({ name: 'Value', typeName: 'String', ...(patch as Partial<DataField>) });

describe('列宽最小最大自适应', () => {
  it('声明区间 → 不输出固定宽度，并按 min/max 约束', () => {
    const config = resolveColumnWidthConfig(field({ minWidth: 140, columnMaxWidth: 320 }), 100);
    expect(config.width).toBeUndefined();
    expect(config.adaptive).toBe(true);
    expect(config.fixed).toBe(false);
    expect(config.declared).toBe(true);
    expect(config.maxWidth).toBe(320);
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
});

describe('区间列样式', () => {
  it('上限写成 max-width，并带上省略所需的溢出样式（区间按 camelCase 读取）', () => {
    expect(widthRangeStyle(field({ minWidth: 120, columnMaxWidth: 240 }))).toEqual({
      minWidth: '120px',
      maxWidth: '240px',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    });
    expect(widthRangeStyle(field({}))).toEqual({});
  });

  it('生成的选择器包含列 class 与 max-width 声明', () => {
    const css = buildColumnRangeCss([
      { name: 'GrantType', field: field({ name: 'GrantType', minWidth: 120, columnMaxWidth: 260 }) },
      { name: 'Id', field: field({ name: 'Id', primaryKey: true }) },
    ]);
    expect(css).toContain('.cube-table-scroll .cube-col-GrantType');
    expect(css).toContain('max-width: 260px;');
    expect(css).toContain('min-width: 120px;');
    // 未声明区间的列不生成规则
    expect(css).not.toContain('.cube-col-Id');
  });
});
