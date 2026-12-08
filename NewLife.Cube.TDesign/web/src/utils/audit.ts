/**
 * 日志审计视图（SPA-66r）。
 *
 * 日志不是普通 CRUD：审计场景的核心是「谁在什么时候做了什么、成功还是失败、失败原因是什么」。
 * 主仓 `LogController` 把 XLog 的 `Success` 列改名为 `Result` 并下发布尔值（列表着色 success/danger），
 * `Remark` 是详细信息（MinWidth 320 / ColumnMaxWidth 640），`Kind` 为日志种类。
 * 本模块提供日志实体的识别规则与审计列分类，由列表页按实体名套用，避免给所有列表套同一排版。
 */
import type { DataField } from '@newlifex/cube';
import { readMeta } from '@/utils/fieldMeta';

/** 日志类实体名（后端 `XLog` 实体，控制器 `LogController`） */
const LOG_ENTITY_NAMES = new Set(['log', 'xlog', 'operatelog', 'auditlog', 'syslog']);

/**
 * 是否为日志审计页。
 *
 * @param entityName 实体类型名（如 `XLog`）
 * @param typePath 页面路径（如 `/Admin/Log`）
 * @returns 是否日志页
 */
export function isAuditLogPage(entityName?: string | null, typePath?: string | null): boolean {
  const name = String(entityName ?? '').trim().toLowerCase();
  if (name && LOG_ENTITY_NAMES.has(name)) return true;
  const path = String(typePath ?? '').trim().toLowerCase().replace(/\/+$/, '');
  return /\/log$/.test(path) || /\/logs$/.test(path);
}

/** 结论列候选字段名（成功/失败/日志种类）与详情列候选字段名 */
const LOG_CONCLUSION_FIELDS = ['Success', 'Result', 'Kind', 'Status', 'Succeeded'];

/** 详情列候选字段名（失败原因/操作内容） */
const LOG_DETAIL_FIELDS = ['Remark', 'Detail', 'Message', 'Content', 'Error'];

/**
 * 生成审计列的视觉权重：结论列居中醒目，详情列最宽且可换行。
 *
 * @param field 列表字段
 * @returns 结论列返回 'conclusion'；详情列返回 'detail'；其余返回 ''
 */
export function auditColumnKind(field: DataField | null | undefined): 'conclusion' | 'detail' | '' {
  if (!field) return '';
  const name = String(readMeta(field, 'name') ?? '').trim().toLowerCase();
  if (LOG_CONCLUSION_FIELDS.some((item) => item.toLowerCase() === name)) return 'conclusion';
  if (LOG_DETAIL_FIELDS.some((item) => item.toLowerCase() === name)) return 'detail';
  return '';
}

