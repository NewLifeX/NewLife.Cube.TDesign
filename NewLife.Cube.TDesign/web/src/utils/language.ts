/**
 * 界面语言偏好。
 *
 * 服务端按 Accept-Language 解析请求语言（菜单、元数据与运行时消息随语言变化），
 * 选择结果写入 localStorage，由 API 客户端统一附加请求头；静态文案保持简体中文。
 */
const STORAGE_KEY = 'cube.tdesign.lang';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取已保存的语言；未设置返回空串 */
export function loadLanguage(): string {
  const store = storage();
  if (!store) return '';
  try {
    return store.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** 保存语言偏好 */
export function saveLanguage(language: string): void {
  const store = storage();
  if (!store) return;
  try {
    if (language) store.setItem(STORAGE_KEY, language);
    else store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** 附加到 API 请求的语言头；未选择时返回空对象（交给浏览器 Accept-Language） */
export function languageHeaders(): Record<string, string> {
  const language = loadLanguage();
  return language ? { 'Accept-Language': language } : {};
}

/** 从右到左书写的语言前缀 */
const RTL_PREFIXES = ['ar', 'fa', 'he', 'ur', 'yi'];

/**
 * 是否 RTL 语言。
 *
 * @param language 语言代码，如 ar-SA
 * @returns 是否从右到左
 */
export function isRtlLanguage(language?: string | null): boolean {
  const prefix = (language ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return RTL_PREFIXES.includes(prefix);
}

/**
 * 同步 `<html lang>` 与 `dir`。
 *
 * 服务端按 Accept-Language 下发本地化文案，前端仍需让浏览器知道当前语言与书写方向，
 * 以正确处理字体、断行、表单方向与无障碍读屏。
 *
 * @param language 语言代码；空值回退到页面已有的 lang 或 zh-CN
 * @param target 目标元素，默认 document.documentElement
 */
export function applyHtmlLanguage(language?: string | null, target?: HTMLElement | null): void {
  const el = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!el) return;
  const current = (language || el.getAttribute('lang') || 'zh-CN').trim();
  el.setAttribute('lang', current);
  el.setAttribute('dir', isRtlLanguage(current) ? 'rtl' : 'ltr');
}
