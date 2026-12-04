/**
 * 主题（深色模式）持久化与页面应用。
 *
 * TDesign 约定在 documentElement 上设置 theme-mode="dark" 切换深色变量。
 */
const STORAGE_KEY = 'cube.tdesign.theme';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取主题偏好；缺省跟随系统 */
export function loadDarkMode(): boolean {
  const store = storage();
  if (store) {
    const saved = store.getItem(STORAGE_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  }
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 保存主题偏好 */
export function saveDarkMode(dark: boolean): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, dark ? 'dark' : 'light');
  } catch {
    /* ignore */
  }
}

/**
 * 应用主题到文档根节点。
 *
 * @param dark 是否深色
 * @param target 目标元素，默认 document.documentElement
 */
export function applyDarkMode(dark: boolean, target?: HTMLElement | null): void {
  const el = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!el) return;
  if (dark) {
    el.setAttribute('theme-mode', 'dark');
    el.setAttribute('data-theme', 'dark');
  } else {
    el.removeAttribute('theme-mode');
    el.removeAttribute('data-theme');
  }
}
