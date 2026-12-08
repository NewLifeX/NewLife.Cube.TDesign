/**
 * 单元格与工具栏渲染器注册表。
 *
 * 后端 `DataField.view` / `ToolbarItem.renderer` 只传名称，前端按名注册实现，
 * 皮肤无需为每个实体写 type switch。内置实现覆盖链接、标签、布尔、金额、百分比、
 * 时长、地区、IP、密码、HTML、Markdown、JSON、虚拟列与行底色。
 */
import { h, type VNode } from 'vue';
import { registerPagePreset, type DataField, type PagePreset, type ToolbarItem } from '@newlifex/cube';
import { Switch as TSwitch } from 'tdesign-vue-next';
import {
  formatFieldValue,
  formatPercent,
  formatMoney,
  formatIp,
  formatPassword,
  formatTimeSpan,
  isBoolField,
  isCapacityField,
  isMoneyField,
  isPercentField,
  isPasswordField,
  jsonPreview,
  rawFieldValue,
} from './format';
import { markdownToSafeText, sanitizeHtml } from './sanitize';

/** 布尔单元格开关的选项 */
export interface BoolSwitchOptions {
  /** 是否可点击（只读/无权限时禁用） */
  disabled: boolean;
  /** 当前是否处于提交中 */
  loading?: boolean;
  /** 切换回调，参数为目标值 */
  onChange: (next: boolean) => void;
}

/** 可用开关切换的字段名（大小写不敏感） */
const SWITCHABLE_BOOL_NAMES = ['enable'];

/** 判断是否是需要渲染成行内开关的布尔字段（只认 Enable） */
export function isSwitchableBoolField(field: DataField): boolean {
  const name = (field.name ?? '').trim().toLowerCase();
  return SWITCHABLE_BOOL_NAMES.includes(name) && field.primaryKey !== true;
}

/** 单元格渲染上下文 */
export interface CellRenderContext {
  /** 数据行 */
  row: Record<string, unknown>;
  /** 原始值 */
  value: unknown;
  /** 布尔字段渲染为可点击开关时携带；缺省按普通布尔展示 */
  boolSwitch?: BoolSwitchOptions;
}

/** 布尔真值判定（兼容 true/1/'1'/'true'） */
function boolOn(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

/** 单元格渲染器：返回 VNode/文本；返回 null 表示交回默认渲染 */
export type CellRenderer = (field: DataField, context: CellRenderContext) => VNode | string | null;

/** 工具栏自定义渲染器 */
export type ToolbarRenderer = (item: ToolbarItem) => void | Promise<void>;

const cellRenderers = new Map<string, CellRenderer>();
const toolbarRenderers = new Map<string, ToolbarRenderer>();

/**
 * 注册单元格渲染器。
 *
 * @param name 渲染器名（对应 DataField.view）
 * @param renderer 渲染函数
 */
export function registerCellRenderer(name: string, renderer: CellRenderer): void {
  if (!name) return;
  cellRenderers.set(name.toLowerCase(), renderer);
}

/**
 * 注册工具栏渲染器。
 *
 * @param name 渲染器名（对应 ToolbarItem.renderer）
 * @param renderer 执行函数
 */
export function registerToolbarRenderer(name: string, renderer: ToolbarRenderer): void {
  if (!name) return;
  toolbarRenderers.set(name.toLowerCase(), renderer);
}

/** 取单元格渲染器 */
export function getCellRenderer(name?: string | null): CellRenderer | undefined {
  return name ? cellRenderers.get(name.toLowerCase()) : undefined;
}

/** 取工具栏渲染器 */
export function getToolbarRenderer(name?: string | null): ToolbarRenderer | undefined {
  return name ? toolbarRenderers.get(name.toLowerCase()) : undefined;
}

/** 清空注册表（测试用） */
export function clearRenderers(): void {
  cellRenderers.clear();
  toolbarRenderers.clear();
}

/** 纯文本包装 */
function text(value: string, className = ''): VNode {
  return h('span', { class: className || undefined }, value);
}

/** 注册内置渲染器 */
export function registerBuiltinRenderers(): void {
  registerCellRenderer('bool', (field, { value, boolSwitch }) => {
    if (boolSwitch) {
      const props: Record<string, unknown> = {
        class: 'cell-bool-switch',
        size: 'small',
        value: boolOn(value),
        disabled: boolSwitch.disabled,
        loading: boolSwitch.loading === true,
        onChange: (next: unknown) => {
          // 开关受控于行数据，提交失败时不会自行改变；由调用方决定回填与刷新
          const target = next === true || next === 'true';
          if (target !== boolOn(value)) boolSwitch.onChange(target);
        },
      };
      return h(TSwitch, props);
    }
    const on = boolOn(value);
    return h('span', { class: ['cell-bool', on ? 'is-on' : 'is-off'] }, on ? '✓' : '✗');
  });

  registerCellRenderer('row-color', (field, { value }) => {
    const on = boolOn(value);
    return h('span', { class: ['cell-bool', on ? 'is-on' : 'is-off'] }, on ? '✓' : '✗');
  });

  registerCellRenderer('tag', (field, { value }) => {
    const label = formatFieldValue(field, value);
    if (!label) return null;
    return h('span', { class: 'cell-tag' }, label);
  });

  registerCellRenderer('money', (field, { value }) => text(formatMoney(field, value), 'cell-number'));
  registerCellRenderer('percent', (field, { value }) => text(formatPercent(field, value), 'cell-number'));
  registerCellRenderer('duration', (field, { value }) => text(formatTimeSpan(field, value), 'cell-number'));
  registerCellRenderer('ip', (field, { value }) => h('span', { class: 'cell-ip', title: String(value ?? '') }, formatIp(value)));
  registerCellRenderer('password', () => text(formatPassword(), 'cell-password'));
  registerCellRenderer('json', (field, { value }) => h('code', { class: 'cell-code' }, jsonPreview(value)));
  registerCellRenderer('markdown', (_field, { value }) => text(markdownToSafeText(value)));
  registerCellRenderer('html', (_field, { value }) => h('div', { class: 'cell-html', innerHTML: sanitizeHtml(value) }));
  registerCellRenderer('virtual', (field, { row, value }) => {
    const label = formatFieldValue(field, value ?? rawFieldValue(row, field));
    return h('span', { class: 'cell-virtual' }, [label || '—', h('em', { class: 'cell-virtual-tag' }, '虚拟')]);
  });
  registerCellRenderer('progress', (field, { value }) => {
    const n = Number(value);
    const percent = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
    return h('span', { class: 'cell-progress' }, [
      h('span', { class: 'cell-progress-bar', style: { width: `${percent}%` } }),
      h('span', { class: 'cell-progress-text' }, isPercentField(field) ? formatPercent(field, value) : `${percent}%`),
    ]);
  });
  registerCellRenderer('capacity', (_field, { value }) => {
    const n = Number(value);
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = Math.abs(n);
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index += 1;
    }
    return text(`${Number.isFinite(n) ? `${size.toFixed(index === 0 ? 0 : 2)} ${units[index]}` : String(value ?? '')}`, 'cell-number');
  });

  // 常用类型别名
  registerCellRenderer('currency', (field, { value }) => text(formatMoney(field, value), 'cell-number'));
  registerCellRenderer('amount', (field, { value }) => text(formatMoney(field, value), 'cell-number'));
  registerCellRenderer('timespan', (field, { value }) => text(formatTimeSpan(field, value), 'cell-number'));
  registerCellRenderer('text', (field, { value }) => text(formatFieldValue(field, value)));
  registerCellRenderer('default', (field, { value }) => text(formatFieldValue(field, value)));
}

// 模块加载即注册内置渲染器，皮肤无需显式初始化
registerBuiltinRenderers();

/** 按字段类型推荐渲染器名（供 preset 与调试使用） */
export function suggestRenderer(field: DataField): string {
  if (isBoolField(field)) return 'bool';
  if (isPercentField(field)) return 'percent';
  if (isMoneyField(field)) return 'money';
  if (isCapacityField(field)) return 'capacity';
  if (isPasswordField(field)) return 'password';
  return 'default';
}

/**
 * 页面呈现配置注册入口。
 *
 * 皮肤在启动时按实体路径注册列顺序、宽度、渲染器与搜索项；共享包 `PageLogic` 会自动应用。
 *
 * @param type 实体路径前缀，如 `/Admin/User`
 * @param preset 呈现配置
 */
export function registerPreset(type: string, preset: PagePreset): void {
  registerPagePreset(type, preset);
}
