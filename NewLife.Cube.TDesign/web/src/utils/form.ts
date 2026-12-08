/**
 * 表单提交与校验。
 *
 * 提交时只回传表单字段（避免把列表行的冗余键写回后端），并按字段类型归一化。
 * 校验覆盖：必填（含 requiredWhen）、长度上限、邮箱/手机/网址格式、数值与 JSON 合法性。
 */
import type { DataField, FieldError } from '@newlifex/cube';
import { resolveModelKey, resolveWidget } from '@newlifex/cube';
import { normalizeCronWeekdays, validateCron } from '@/utils/cron';

/** 数值类型名（小写） */
const NUMERIC_TYPES = new Set([
  'int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float',
]);

/** 多值拆分（与 format.splitMultiValue 同口径，避免表单模块依赖展示模块） */
function splitMulti(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
    } catch {
      /* 按逗号串处理 */
    }
  }
  return text.split(',').map((item) => item.trim()).filter(Boolean);
}

/** 空值判定（与共享包 isBlankValue 同口径，含空数组） */
export function isBlank(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** 字段是否必填：模型级 requiredWhen 优先，其次静态 required */
export function isFieldRequired(field: DataField, model?: Record<string, unknown>): boolean {
  if (field.requiredWhen && model) return !!field.requiredWhen(model);
  return !!field.required;
}

/** 字段是否可见：模型级 visibleWhen 优先 */
export function isFieldVisible(field: DataField, model?: Record<string, unknown>): boolean {
  if (field.visibleWhen && model) return !!field.visibleWhen(model);
  return true;
}

/**
 * 按字段类型归一化提交值。
 *
 * - 数值字段（含数值枚举 / 数值映射键）转 Number；
 * - 多选字段转逗号串；
 * - 布尔字段保持布尔；
 * - 空串保留（后端按可空处理）。
 *
 * @param field 字段元数据
 * @param value 表单值
 * @returns 提交值
 */
export function normalizeFieldValue(field: DataField, value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value === 'string' && value.trim() === '') return '';
  if (Array.isArray(value)) return value.map(String).join(',');

  const widget = resolveWidget(field).widget;
  // Cron 字段（itemType=cron）：提交前把星期英文缩写归一为数字（MON → 1）
  if (String(field.itemType ?? '').trim().toLowerCase() === 'cron') return normalizeCronWeekdays(String(value));
  if (widget === 'lovMulti' || widget === 'checkbox') return splitMulti(value).join(',');
  if (widget === 'switch') return value === true || value === 'true' || value === 1 || value === '1';

  const type = (field.typeName ?? '').trim().toLowerCase();
  const dataSource = field.dataSource;
  let numeric = NUMERIC_TYPES.has(type);
  if (!numeric && dataSource && Object.keys(dataSource).length > 0) {
    // 数据源键全为数字时，后端按数值枚举解析
    numeric = Object.keys(dataSource).every((key) => /^-?\d+$/.test(key)) && !['string', 'boolean', 'datetime', 'guid'].includes(type);
  }
  if (!numeric && field.mapField && NUMERIC_TYPES.has((field.mapTypeName ?? '').toLowerCase())) numeric = true;
  if (numeric) {
    const n = Number(value);
    return Number.isNaN(n) ? value : n;
  }
  return typeof value === 'string' ? value.trim() : value;
}

/** 读取表单模型中的字段值（映射字段落到关联键） */
export function fieldFormValue(field: DataField, model: Record<string, unknown>): unknown {
  return model[resolveModelKey(field, model)];
}

/**
 * 构建提交数据：只包含表单字段。
 *
 * @param fields 表单字段
 * @param model 表单模型
 * @param pkField 主键字段名
 * @param isEdit 是否编辑（编辑时补齐主键）
 * @returns 提交数据
 */
export function buildSubmitData(
  fields: DataField[],
  model: Record<string, unknown>,
  pkField: string,
  isEdit: boolean,
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const field of fields) {
    const key = resolveModelKey(field, model);
    if (!(key in model)) continue;
    // 映射字段（RoleName → RoleId）提交关联键，后端按关联键落库
    const submitKey = field.mapField || field.name;
    data[submitKey] = normalizeFieldValue(field, model[key]);
  }
  if (isEdit) {
    const pkKey = resolveModelKey({ name: pkField }, model);
    const pkValue = model[pkKey] ?? model[pkField] ?? model[pkField.toLowerCase()];
    if (pkValue !== undefined && pkValue !== null && data[pkField] === undefined) data[pkField] = pkValue;
  }
  return data;
}

const MAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^1[3-9]\d{9}$/;
const URL_PATTERN = /^(https?:\/\/|\/)\S+$/i;

/**
 * 表单校验。
 *
 * @param fields 表单字段
 * @param model 表单模型
 * @returns 字段错误列表；空数组表示通过
 */
export function validateFields(fields: DataField[], model: Record<string, unknown>): FieldError[] {
  const errors: FieldError[] = [];
  for (const field of fields) {
    if (!isFieldVisible(field, model)) continue;
    const value = fieldFormValue(field, model);
    const label = field.displayName || field.name;

    if (isFieldRequired(field, model) && isBlank(value)) {
      errors.push({ field: field.name, message: `${label}不能为空` });
      continue;
    }
    if (isBlank(value)) continue;

    const widget = resolveWidget(field).widget;
    // Cron 字段（itemType=cron）：六段完整且取值合法才允许提交
    if (String(field.itemType ?? '').trim().toLowerCase() === 'cron') {
      const cron = validateCron(normalizeCronWeekdays(String(value)));
      if (cron === 'incomplete') {
        errors.push({ field: field.name, message: `${label}需要 6 段：秒 分 时 日 月 周` });
        continue;
      }
      if (cron === 'invalid') {
        errors.push({ field: field.name, message: `${label}存在超出取值范围的段` });
        continue;
      }
    }
    const type = (field.typeName ?? '').toLowerCase();
    if (type === 'string' && field.length && field.length > 0) {
      const length = Array.isArray(value) ? value.join(',').length : String(value).length;
      if (field.length > 0 && length > field.length) {
        errors.push({ field: field.name, message: `${label}长度不能超过 ${field.length} 个字符` });
        continue;
      }
    }
    if (widget === 'email' && !MAIL_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: `${label}格式不正确` });
      continue;
    }
    if (widget === 'phone' && !MOBILE_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: `${label}格式不正确` });
      continue;
    }
    if (widget === 'url' && !URL_PATTERN.test(String(value))) {
      errors.push({ field: field.name, message: `${label}必须是合法网址` });
      continue;
    }
    if (widget === 'number' || widget === 'mapInput') {
      if (!Number.isFinite(Number(value))) {
        errors.push({ field: field.name, message: `${label}必须是数字` });
        continue;
      }
    }
    if (widget === 'json') {
      try {
        JSON.parse(String(value));
      } catch {
        errors.push({ field: field.name, message: `${label}必须是合法 JSON` });
      }
    }
  }
  return errors;
}

/** 校验错误 → 单行提示 */
export function formatFieldErrors(errors: FieldError[]): string {
  return errors.map((item) => item.message).join('；');
}
