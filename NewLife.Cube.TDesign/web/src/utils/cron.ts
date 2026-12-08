/**
 * Cron 表达式纯逻辑（SPA-34r）。
 *
 * 后端把 Cron 字段标记为 `itemType=cron`。本模块只做文本运算，供编辑器组件与单测复用：
 * 六段拆合、星期英文缩写归一为数字、常用模板、段数/取值校验与人话预览。
 *
 * 表达式按 Quartz 口径使用六段：秒 分 时 日 月 周。
 */
import { translate } from '@/utils/i18n';

/** 六段名称，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** 单段名称 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段的取值范围（用于输入提示与合法性校验） */
export const CRON_RANGES: Record<CronSegment, { min: number; max: number }> = {
  second: { min: 0, max: 59 },
  minute: { min: 0, max: 59 },
  hour: { min: 0, max: 23 },
  day: { min: 1, max: 31 },
  month: { min: 1, max: 12 },
  week: { min: 0, max: 6 },
};

/** 星期英文缩写 → 数字（SUN=0） */
export const WEEK_ABBREVIATIONS: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

/** 月份英文缩写 → 数字（Quartz 允许 JAN 等写法） */
export const MONTH_ABBREVIATIONS: Record<string, string> = {
  JAN: '1',
  FEB: '2',
  MAR: '3',
  APR: '4',
  MAY: '5',
  JUN: '6',
  JUL: '7',
  AUG: '8',
  SEP: '9',
  OCT: '10',
  NOV: '11',
  DEC: '12',
};

/** 常用模板：名称为词条键，值为六段表达式 */
export const CRON_PRESETS: Array<{ key: string; value: string }> = [
  { key: '每分钟执行一次', value: '* * * * * *' },
  { key: '每 5 分钟', value: '0 */5 * * * *' },
  { key: '每小时整点', value: '0 0 * * * *' },
  { key: '每天 9 点', value: '0 0 9 * * *' },
  { key: '工作日 9 点', value: '0 0 9 ? * 1-5' },
  { key: '每周一 9 点', value: '0 0 9 ? * 1' },
  { key: '每月 1 号零点', value: '0 0 0 1 * *' },
];

/** 段名 → 中文单位词条 */
const SEGMENT_UNITS: Record<CronSegment, string> = {
  second: '秒',
  minute: '分',
  hour: '时',
  day: '日',
  month: '月',
  week: '周',
};

/** 星期数字 → 词条键 */
const WEEK_LABELS: Record<string, string> = {
  '0': '周日',
  '1': '周一',
  '2': '周二',
  '3': '周三',
  '4': '周四',
  '5': '周五',
  '6': '周六',
};

/** 拆分表达式为段（去除多余空白） */
export function splitCron(expression: string | null | undefined): string[] {
  return String(expression ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * 补齐/截断为六段便于分区编辑；缺失段补 `*`。
 *
 * @param expression 表达式
 * @returns 固定长度的六段数组
 */
export function cronSegments(expression: string | null | undefined): string[] {
  const parts = splitCron(expression);
  return CRON_SEGMENTS.map((_, index) => parts[index] ?? '*');
}

/**
 * 段数是否完整（恰为 6 段）。
 *
 * @param expression 表达式
 * @returns 是否六段
 */
export function isCompleteCron(expression: string | null | undefined): boolean {
  return splitCron(expression).length === 6;
}

/**
 * 把星期/月份英文缩写替换成数字，其它 token 原样保留。
 *
 * 星期段（第 6 段）还支持 `MON-FRI`、`MON,WED` 等组合写法。
 *
 * @param expression 表达式
 * @returns 归一后的表达式
 */
export function normalizeCronWeekdays(expression: string | null | undefined): string {
  return splitCron(expression)
    .map((part, index) => {
      if (index === 5) {
        return part.replace(/[A-Za-z]+/g, (word) => WEEK_ABBREVIATIONS[word.toUpperCase()] ?? word);
      }
      if (index === 4) {
        return part.replace(/[A-Za-z]+/g, (word) => MONTH_ABBREVIATIONS[word.toUpperCase()] ?? word);
      }
      return part;
    })
    .join(' ');
}

/** 单段中的数字 token 是否都在取值范围内 */
function segmentValuesValid(segment: CronSegment, part: string): boolean {
  const { min, max } = CRON_RANGES[segment];
  const tokens = part.match(/\d+/g) ?? [];
  return tokens.every((token) => {
    const value = Number(token);
    return value >= min && value <= max;
  });
}

/**
 * 校验表达式。
 *
 * @param expression 表达式
 * @returns 段数不正确时返回 `incomplete`；段内取值越界返回 `invalid`；通过返回 null
 */
export function validateCron(expression: string | null | undefined): 'incomplete' | 'invalid' | null {
  const parts = splitCron(expression);
  if (parts.length !== 6) return 'incomplete';
  for (let index = 0; index < parts.length; index++) {
    const segment = CRON_SEGMENTS[index];
    if (!segmentValuesValid(segment, parts[index])) return 'invalid';
  }
  return null;
}

/** 星期段取值 → 可读名称；无法识别时原样返回 */
function weekName(value: string): string {
  const key = WEEK_LABELS[value];
  return key ? translate(key) : value;
}

/**
 * 把单段翻译成人话：覆盖通配、步进、区间、枚举与单值。
 *
 * @param segment 段名
 * @param value 段文本
 * @returns 中文短语（已走词表）
 */
export function describeCronSegment(segment: CronSegment, value: string): string {
  const unit = translate(SEGMENT_UNITS[segment]);
  if (segment === 'week' && value === '?') return translate('每周任意一天');
  if (value === '*') return translate('每{0}', unit);
  if (value === '?') return translate('任意{0}', unit);
  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return translate('每 {0} {1}', step[1], unit);

  const range = /^(\S+)-(\S+)$/.exec(value);
  if (range) {
    const from = segment === 'week' ? weekName(range[1]) : range[1];
    const to = segment === 'week' ? weekName(range[2]) : range[2];
    return translate('{0} 至 {1} {2}', from, to, unit);
  }

  const list = value.split(',');
  if (list.length > 1) {
    const names = list.map((item) => (segment === 'week' ? weekName(item) : item));
    return translate('{0} 的 {1}', names.join('、'), unit);
  }

  if (segment === 'week') return weekName(value);
  return translate('第 {0} {1}', value, unit);
}

/**
 * 把完整表达式翻译成人话预览。
 *
 * @param expression 表达式
 * @returns 可读描述；段数不足时返回空串
 */
export function describeCron(expression: string | null | undefined): string {
  const parts = splitCron(expression);
  if (parts.length !== 6) return '';
  return CRON_SEGMENTS.map((segment, index) => describeCronSegment(segment, parts[index])).join(translate('，'));
}
