/**
 * 列表 / 详情 / 统计行的取值与展示格式化。
 *
 * 后端下发的字段名是 PascalCase，行数据键是 camelCase；取值统一走共享包的 getFieldValue。
 * 本模块只负责「值 → 文本」，控件渲染由 FieldInput / DynamicPage 负责。
 */
import type { DataField } from '@newlifex/cube';
import { getFieldValue, resolveWidget, splitTimeSpan, timeSpanUnitOfDescription } from '@newlifex/cube';

/** 字段在数据行中的原始值（优先 valueField，如名称列优先取昵称） */
export function rawFieldValue(record: Record<string, unknown> | null | undefined, field: DataField): unknown {
  if (!record || !field) return undefined;
  if (field.valueField) {
    const value = getFieldValue(record, field.valueField);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return getFieldValue(record, field.name);
}

/** 纯日期字段：ItemType=date，或无 ItemType 且字段名以 Date/day 结尾 */
export function isDateOnlyField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  if (itemType === 'date') return true;
  if (itemType) return false;
  return /(date|day)$/i.test(field.name ?? '');
}

function pad(value: number, size = 2): string {
  return String(value).padStart(size, '0');
}

/**
 * 日期时间格式化：兼容 ISO（2026-12-02T14:03:05）、空格分隔与时间戳。
 *
 * @param value 原始值
 * @param withTime 是否显示时间部分
 * @returns 格式化文本；非法值原样转字符串
 */
export function formatDateTime(value: unknown, withTime = true): string {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);
    const text = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return withTime ? `${text} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : text;
  }

  const text = String(value).trim();
  if (!text) return '';
  // 已是常见格式时只做裁剪，避免时区转换改变显示值
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (match) {
    const date = `${match[1]}-${match[2]}-${match[3]}`;
    if (!withTime) return date;
    const time = `${match[4] ?? '00'}:${match[5] ?? '00'}:${match[6] ?? '00'}`;
    return `${date} ${time}`;
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return text;
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return withTime ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : day;
}

/** 时长展示：按存储单位换算为 时:分:秒 */
export function formatTimeSpan(field: DataField, value: unknown): string {
  const unit = timeSpanUnitOfDescription(field.description);
  const parts = splitTimeSpan(value, unit);
  const seconds = unit === 'milliseconds' ? String(parts.seconds.toFixed(3)).padStart(6, '0') : pad(parts.seconds);
  return `${pad(parts.hours)}:${pad(parts.minutes)}:${seconds}`;
}

/** 数字展示：Decimal 按 scale 补齐小数位，其余转字符串 */
export function formatNumber(field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const type = (field.typeName ?? '').toLowerCase();
  if (type === 'decimal' && field.scale && field.scale > 0) return n.toFixed(field.scale);
  return String(n);
}

/** 多值拆分：逗号串 / 数组 / JSON 数组 */
export function splitMultiValue(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      /* 非 JSON，按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

/** 富文本摘要：去标签 + 常见实体还原（列表单元格不渲染 HTML） */
export function htmlToText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h\d)>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** JSON 摘要：压缩为单行并截断，便于列表阅读 */
export function jsonPreview(value: unknown, maxLength = 120): string {
  if (value === null || value === undefined || value === '') return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const compact = String(text).replace(/\s+/g, ' ');
  return compact.length > maxLength ? `${compact.slice(0, maxLength)}…` : compact;
}

/**
 * 单元格文本（列表 / 统计行 / 详情通用）。
 *
 * 规则：字典翻译 → 布尔 → 日期 → 时长 → 数字 → 富文本摘要 / JSON 摘要 → 多值翻译。
 *
 * @param field 字段元数据
 * @param value 原始值
 * @returns 展示文本；空值返回空串
 */
export function formatFieldValue(field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  const widget = resolveWidget(field).widget;
  if (widget === 'switch') return value === true || value === 'true' || value === 1 || value === '1' ? '是' : '否';
  if (widget === 'datetime') return formatDateTime(value, true);
  if (widget === 'date') return formatDateTime(value, false);
  if (widget === 'timeSpan') return formatTimeSpan(field, value);
  if (widget === 'number' || widget === 'mapInput') return formatNumber(field, value);
  if (widget === 'html') return htmlToText(value);
  if (widget === 'json') return jsonPreview(value);

  const dataSource = field.dataSource && Object.keys(field.dataSource).length > 0 ? field.dataSource : undefined;
  if (dataSource) {
    const values = splitMultiValue(value);
    if (values.length > 1) return values.map((item) => dataSource[item] ?? item).join('、');
    return dataSource[String(value)] ?? String(value);
  }

  if (Array.isArray(value)) return value.join('、');
  return String(value);
}

/** 链接字段解析：URL 变量替换 + 展示文本（text 支持 {字段} 占位符） */
export function resolveFieldLink(
  field: DataField,
  record: Record<string, unknown>,
): { href: string; text: string; target: '_blank' | '_self' } | null {
  if (!field.url) return null;
  const href = String(field.url).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = getFieldValue(record, key);
    return value === undefined || value === null ? '' : encodeURIComponent(String(value));
  });
  const rawText = field.text ? String(field.text).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = getFieldValue(record, key);
    return value === undefined || value === null ? '' : String(value);
  }) : '';
  const text = rawText || formatFieldValue(field, rawFieldValue(record, field));
  const target = field.target === '_blank' ? '_blank' : '_self';
  return { href, text, target };
}

/** 图片 / 颜色单元格外壳判定（供表格自定义渲染使用） */
export function isImageField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return itemType.startsWith('image') || itemType === 'avatar' || itemType === 'photo';
}

/** 文件字段判定 */
export function isFileField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').trim().toLowerCase();
  return itemType.startsWith('file') || itemType === 'attachment' || itemType === 'files';
}

/** 颜色字段判定 */
export function isColorField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'color';
}

/** 图标字段判定 */
export function isIconField(field: DataField): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'icon';
}

/** 统计行数值：直接格式化，空列返回空串 */
export function formatStatValue(field: DataField, value: unknown): string {
  return formatFieldValue(field, value);
}
