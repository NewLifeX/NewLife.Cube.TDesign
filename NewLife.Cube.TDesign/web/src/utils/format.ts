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
    if (value !== undefined && value !== null && value !== '') {
      // 关联列（如 UserName）同时回填关联键（UserId），供模板里的成员管理/详情链接使用
      if (field.mapField) {
        const mapName = String(field.mapField);
        const mapKey = Object.keys(record).find((key) => key.toLowerCase() === mapName.toLowerCase()) ?? mapName;
        if (record[mapKey] === undefined || record[mapKey] === null) record[mapKey] = value;
      }
      return value;
    }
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
    // 未赋值时间（0001-01-01）不展示，避免列表出现无意义的最小日期
    if (match[1] === '0001' && match[2] === '01' && match[3] === '01') return '';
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

/** 数字展示：Decimal 按 scale 补齐小数位，整数加千分位 */
export function formatNumber(field: DataField, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const type = (field.typeName ?? '').toLowerCase();
  if (type === 'decimal' && field.scale && field.scale > 0) return n.toFixed(field.scale);
  if (Number.isInteger(n)) return n.toLocaleString('zh-CN');
  return String(n);
}

/** 百分比：值已是百分数（12.5 → 12.5%）；`percent01` 约定 0.125 → 12.5% */
export function formatPercent(field: DataField, value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  const itemType = (field.itemType ?? '').toLowerCase();
  const ratio = itemType.includes('01') || itemType === 'rate';
  const number = ratio ? n * 100 : n;
  const digits = field.scale && field.scale > 0 ? field.scale : 2;
  return `${number.toFixed(digits).replace(/\.?0+$/, '')}%`;
}

/** 金额：¥ + 千分位 + 两位小数 */
export function formatMoney(field: DataField, value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  const digits = field.scale && field.scale > 0 ? field.scale : 2;
  return `¥${n.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

/** 容量：按 1024 进制换算到 KB/MB/GB/TB */
export function formatCapacity(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let size = Math.abs(n);
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${n < 0 ? '-' : ''}${size.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

/** IP 地址只做去空白，归属地由单元格 title 展示 */
export function formatIp(value: unknown): string {
  return String(value ?? '').trim();
}

/** 密码掩码：列表不回显任何内容 */
export function formatPassword(): string {
  return '******';
}

/** Markdown 摘要：去掉常见标记后截断 */
export function markdownToText(value: unknown, maxLength = 160): string {
  const text = String(value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~`|-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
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

  const itemType = (field.itemType ?? '').trim().toLowerCase();
  const typeName = (field.typeName ?? '').toLowerCase();
  if (itemType === 'password' || typeName === 'password') return formatPassword();
  if (itemType === 'percent' || itemType === 'percentage' || itemType === 'rate' || itemType === 'percent01') return formatPercent(field, value);
  if (itemType === 'money' || itemType === 'currency' || itemType === 'amount') return formatMoney(field, value);
  if (itemType === 'gmk' || itemType === 'capacity' || itemType === 'filesize') return formatCapacity(value);
  if (itemType === 'ip' || itemType === 'ipaddress') return formatIp(value);
  if (itemType === 'markdown' || itemType === 'md') return markdownToText(value);
  if (itemType.startsWith('area')) return String(value);

  const widget = resolveWidget(field).widget;
  if (widget === 'password') return formatPassword();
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
  if (!field.url || !linkTemplateHasValue(field.url, record)) return null;
  const href = String(field.url).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = getFieldValue(record, key);
    return value === undefined || value === null ? '' : encodeURIComponent(String(value));
  });
  const rawText = field.text ? String(field.text).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = getFieldValue(record, key);
    return value === undefined || value === null ? '' : String(value);
  }) : '';
  // 虚拟列没有行值也没有 text 时回退列名，避免整列只剩链接地址而失去语义
  const text = rawText || formatFieldValue(field, rawFieldValue(record, field)) || String(field.displayName ?? '');
  const target = field.target === '_blank' ? '_blank' : '_self';
  return { href, text, target };
}

/** URL 模板中的 {字段} 是否都有行值；没有占位符视为有效（空 TraceId 不生成星尘坏链接） */
function linkTemplateHasValue(template: string, record: Record<string, unknown>): boolean {
  return Array.from(template.matchAll(/\{(\w+)\}/g), (match) => match[1]).every((key) => {
    const value = getFieldValue(record, key);
    return value !== undefined && value !== null && value !== '';
  });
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

/** ItemType 小写 */
function itemTypeOf(field: DataField): string {
  return (field.itemType ?? '').trim().toLowerCase();
}

/** 布尔字段 */
export function isBoolField(field: DataField): boolean {
  return itemTypeOf(field) === 'bool' || itemTypeOf(field) === 'boolean' || (field.typeName ?? '').toLowerCase() === 'boolean';
}

/** 百分比字段 */
export function isPercentField(field: DataField): boolean {
  const itemType = itemTypeOf(field);
  return ['percent', 'percentage', 'rate', 'percent01'].includes(itemType);
}

/** 金额字段 */
export function isMoneyField(field: DataField): boolean {
  return ['money', 'currency', 'amount'].includes(itemTypeOf(field));
}

/** 容量字段 */
export function isCapacityField(field: DataField): boolean {
  return ['gmk', 'capacity', 'filesize'].includes(itemTypeOf(field));
}

/** IP 字段 */
export function isIpField(field: DataField): boolean {
  return ['ip', 'ipaddress'].includes(itemTypeOf(field));
}

/** 密码字段 */
export function isPasswordField(field: DataField): boolean {
  return itemTypeOf(field) === 'password' || (field.typeName ?? '').toLowerCase() === 'password';
}

/** 虚拟列 */
export function isVirtualField(field: DataField): boolean {
  return field.virtual === true;
}

/** Markdown 字段 */
export function isMarkdownField(field: DataField): boolean {
  return ['markdown', 'md'].includes(itemTypeOf(field));
}

/** HTML 富文本字段 */
export function isHtmlField(field: DataField): boolean {
  return ['html', 'richtext'].includes(itemTypeOf(field));
}

/** JSON 字段 */
export function isJsonField(field: DataField): boolean {
  return ['json', 'code'].includes(itemTypeOf(field));
}

/** 地区字段 */
export function isAreaField(field: DataField): boolean {
  return itemTypeOf(field).startsWith('area');
}

/** 多选字段 */
export function isMultiSelectField(field: DataField): boolean {
  return field.multiple === true || itemTypeOf(field).includes('multiple') || itemTypeOf(field) === 'checkbox';
}

/** 彩色文字：字段 props.color 或 class=text-* 提供颜色 */
export function cellColorOf(field: DataField): string {
  const color = field.props?.color;
  if (typeof color === 'string' && color) return color;
  const className = (field.class ?? '').toLowerCase();
  if (className.includes('text-danger')) return 'var(--td-error-color)';
  if (className.includes('text-warning')) return 'var(--td-warning-color)';
  if (className.includes('text-success')) return 'var(--td-success-color)';
  if (className.includes('text-primary')) return 'var(--td-brand-color)';
  return '';
}

/** 单元格额外 class：来自 ListField.class */
export function cellClassOf(field: DataField): string {
  return field.class ?? '';
}

/**
 * 行底色：字段 `view === 'row-color'` 时按值映射语义色。
 *
 * 约定：false/0/停用/禁用/失败 → muted；true/1/启用/正常 → 无底色；
 * 字符串命中 danger/warning/success/muted 时直接使用。
 *
 * @param fields 列表字段
 * @param row 数据行
 * @returns 行 class；无匹配返回空串
 */
export function resolveRowClass(fields: DataField[], row: Record<string, unknown>): string {
  const field = fields.find((item) => item.view === 'row-color');
  if (!field) return '';
  const value = rawFieldValue(row, field);
  if (value === false || value === 0 || value === '0') return 'cube-row-muted';
  const text = String(value ?? '').toLowerCase();
  if (['danger', 'error', 'urgent'].includes(text)) return 'cube-row-danger';
  if (['warning', 'warn'].includes(text)) return 'cube-row-warning';
  if (['success', 'ok', 'enabled'].includes(text)) return 'cube-row-success';
  if (['muted', 'disabled', '停用', '禁用', '失败', '禁用中'].includes(text)) return 'cube-row-muted';
  return '';
}

/** 统计值是否应显示（空串不显示） */
export function hasStatValue(value: string): boolean {
  return value !== '';
}

/** 格式化 JSON 文本用于只读详情；非法原文原样返回 */
export function formatJsonText(value: unknown, indent = 2): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  if (!text.trim()) return '';
  try {
    return JSON.stringify(JSON.parse(text), null, Math.max(0, indent)) ?? text;
  } catch {
    return text;
  }
}
