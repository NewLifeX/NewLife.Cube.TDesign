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
