/**
 * XSS 清理与上传限制。
 *
 * 列表/详情中的 HTML 与 Markdown 来自用户或第三方数据，渲染前必须清理：
 * 去掉脚本、内联事件与危险协议；上传控件统一给出类型/大小限制提示。
 */

/** 默认上传大小上限（MB）。后端可用 CubeSetting.UploadMaxSize 覆盖，前端只做提前提示 */
export const DEFAULT_UPLOAD_MAX_MB = 10;

/** HTML 转义 */
export function escapeHtml(text: unknown): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const BLOCKED_TAGS = /<\s*(script|style|iframe|object|embed|link|meta|form|input|textarea|button)\b[\s\S]*?<\s*\/\s*\1\s*>/gi;

/**
 * 清理 HTML 片段。
 *
 * @param html 原始 HTML
 * @returns 可安全插入 innerHTML 的 HTML
 * @example sanitizeHtml('<img src=x onerror=alert(1)>') // '<img src=x >'
 */
export function sanitizeHtml(html: unknown): string {
  return String(html ?? '')
    .replace(BLOCKED_TAGS, '')
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|form|input|textarea|button)\b[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|xlink:href)\s*=\s*("([^"]*)"|'([^']*)')/gi, (match, attr: string, _quoted, double: string, single: string) => {
      const url = String(double ?? single ?? '').trim();
      if (/^\s*(javascript:|vbscript:|data:text\/html)/i.test(url)) return ` ${attr}="#"`;
      return match;
    });
}

/** Markdown 转纯文本（用于列表摘要，不渲染 HTML） */
export function markdownToSafeText(value: unknown, maxLength = 200): string {
  const text = String(value ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

/** 上传校验参数 */
export interface UploadRule {
  /** accept 字符串，如 image/*,.pdf */
  accept?: string;
  /** 最大体积（MB） */
  maxSizeMb?: number;
}

/**
 * 校验上传文件。
 *
 * @param file 文件
 * @param rule 规则
 * @returns 错误提示；通过返回 null
 */
export function validateUpload(file: File, rule: UploadRule = {}): string | null {
  const maxSize = rule.maxSizeMb ?? DEFAULT_UPLOAD_MAX_MB;
  if (maxSize > 0 && file.size > maxSize * 1024 * 1024) return `文件不能超过 ${maxSize} MB`;
  const accept = (rule.accept ?? '').trim();
  if (!accept) return null;
  const name = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();
  const matched = accept.split(',').some((raw) => {
    const item = raw.trim().toLowerCase();
    if (!item) return false;
    if (item.startsWith('.')) return name.endsWith(item);
    if (item.endsWith('/*')) return mime.startsWith(item.slice(0, -1));
    return mime === item;
  });
  return matched ? null : `文件类型不支持，请选择 ${accept}`;
}
