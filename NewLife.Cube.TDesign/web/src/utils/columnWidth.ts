/**
 * 列表列宽：最小/最大区间自适应（SPA-21s）。
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 以元数据 `minWidth` / `columnMaxWidth` 下发。
 * 约定：
 * - 未声明区间的列保持原宽度（由共享包 `resolveColumnWidth` 给出，可能为 undefined 表示自适应）；
 * - 声明区间的列切到 auto 列宽（宽度 = minWidth），内容长时由表格撑到上限，超过上限省略并悬浮看全文；
 * - 区间相等等价于固定宽度。
 *
 * TDesign 表格不提供 CSS min-width/max-width 列约束，这里把区间翻译成列配置：
 * `width = minWidth`、`ellipsis` 承接省略与悬浮全文、`resizable` 允许人工微调。
 */
import type { DataField } from '@newlifex/cube';
import { resolveWidthRange } from '@/utils/fieldMeta';

/** 列宽解析结果 */
export interface ColumnWidthConfig {
  /** 列宽（像素）；undefined 表示交给表格自适应 */
  width?: number;
  /** 是否按区间自适应（内容可撑开、超上限省略） */
  adaptive: boolean;
  /** 是否固定宽度（区间相等，或未声明但共享包给了固定像素） */
  fixed: boolean;
  /** 是否声明了区间 */
  declared: boolean;
}

/**
 * 解析列表列的宽度配置。
 *
 * @param field 列表字段元数据
 * @param fallback 未声明区间时的原宽度（共享包 resolveColumnWidth 的结果）
 * @returns 列宽配置
 */
export function resolveColumnWidthConfig(
  field: DataField,
  fallback?: number | undefined,
): ColumnWidthConfig {
  const range = resolveWidthRange(field);
  if (!range) {
    return { width: fallback, adaptive: false, fixed: fallback !== undefined, declared: false };
  }

  // 区间相等：等价固定宽度
  if (range.min && range.max && range.min === range.max) {
    return { width: range.min, adaptive: false, fixed: true, declared: true };
  }
  // 只有上限：按自适应处理，起点回退到原宽度或上限
  const width = range.min ?? fallback ?? range.max;
  return { width, adaptive: true, fixed: false, declared: true };
}

/**
 * 由区间生成列宽样式（用于统计行等自绘表格与列宽保持一致）。
 *
 * @param field 列表字段元数据
 * @returns CSS 样式对象；未声明区间时返回空对象
 */
export function widthRangeStyle(field: DataField): Record<string, string> {
  const range = resolveWidthRange(field);
  if (!range) return {};
  const style: Record<string, string> = {};
  if (range.min) style.minWidth = `${range.min}px`;
  if (range.max) style.maxWidth = `${range.max}px`;
  return style;
}
