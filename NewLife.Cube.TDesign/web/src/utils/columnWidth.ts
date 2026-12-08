/**
 * 列表列宽：最小/最大区间自适应（SPA-21s）。
 *
 * 后端 `ListField.MinWidth` / `ColumnMaxWidth` 以元数据 `minWidth` / `columnMaxWidth` 下发。约定：
 * - 未声明区间的列保持原宽度（由共享包 `resolveColumnWidth` 给出，可能是固定像素或 undefined 自适应）；
 * - 声明区间的列不输出固定列宽，交给表格按内容撑开，并在最小/最大之间取值；
 * - 内容超过上限时省略，悬浮显示全文；
 * - 区间相等等价于固定宽度。
 *
 * TDesign 表格没有列级 min/max CSS 约束，因此区间列用「不设 width + ellipsis(showTitle)」实现自适应与
 * 省略/悬浮，上限由列样式里的 `max-width` 硬截断（见 `widthRangeStyle`）。自适应列不允许拖动
 * （拖动会写成固定像素，与区间语义冲突）。
 */
import type { DataField } from '@newlifex/cube';
import { resolveWidthRange } from '@/utils/fieldMeta';

/** 列宽解析结果 */
export interface ColumnWidthConfig {
  /** 列宽（像素）；undefined 表示交给表格按内容自适应（区间列一律不输出固定宽度） */
  width?: number;
  /** 是否区间自适应（内容可撑开、超上限省略并可悬浮看全文） */
  adaptive: boolean;
  /** 是否固定宽度（区间相等，或未声明区间但共享包给了固定像素） */
  fixed: boolean;
  /** 是否声明了区间 */
  declared: boolean;
  /** 上限宽度（像素），用于列样式硬截断 */
  maxWidth?: number;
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
  // 区间自适应：不输出固定宽度，由 min/max 约束（max 通过列样式硬截断）
  return { width: undefined, adaptive: true, fixed: false, declared: true, maxWidth: range.max };
}

/**
 * 区间列的 CSS 约束：最小/最大宽度，超过上限省略并可悬浮看全文。
 *
 * @param field 列表字段元数据
 * @returns CSS 样式对象；未声明区间时返回空对象
 */
export function widthRangeStyle(field: DataField): Record<string, string> {
  const range = resolveWidthRange(field);
  if (!range) return {};
  const style: Record<string, string> = {};
  if (range.min) style.minWidth = `${range.min}px`;
  if (range.max) {
    style.maxWidth = `${range.max}px`;
    style.overflow = 'hidden';
    style.textOverflow = 'ellipsis';
    style.whiteSpace = 'nowrap';
  }
  return style;
}

/**
 * 把样式对象序列化为 CSS 声明块。
 *
 * @param style 样式对象（camelCase 键）
 * @returns `min-width: 120px; max-width: 260px;` 形式的声明串
 */
export function styleDeclarations(style: Record<string, string>): string {
  return Object.entries(style)
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}: ${value};`)
    .join(' ');
}

/**
 * 生成区间列的样式表：为每个声明了上限的列输出 `.cube-table-scroll .cube-col-{name} { … }`。
 *
 * @param fields 展示字段（字段名 + 元数据）
 * @returns CSS 文本；没有区间列时返回空串
 */
export function buildColumnRangeCss(fields: Array<{ name: string; field: DataField }>): string {
  const rules: string[] = [];
  for (const item of fields) {
    const config = resolveColumnWidthConfig(item.field);
    if (!config.adaptive) continue;
    const style = widthRangeStyle(item.field);
    if (!Object.keys(style).length) continue;
    rules.push(`.cube-table-scroll .cube-col-${item.name} { ${styleDeclarations(style)} }`);
  }
  return rules.join('\n');
}
