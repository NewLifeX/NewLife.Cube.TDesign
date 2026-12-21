/**
 * 外观偏好：主题三态、布局三态、密度两态。
 *
 * 与语言偏好一样落 localStorage；主题/布局/密度直接写 `<html data-*>`，
 * 由样式表与 TDesign 语义变量共同生效。`darkMode` 是主题在“深色/浅色”上的解析结果，
 * 供只需要布尔值的旧调用继续使用。
 */
export type ThemeMode = 'light' | 'dark' | 'auto';
export type LayoutMode = 'side' | 'top' | 'mix';
export type DensityMode = 'default' | 'compact';

const THEME_KEY = 'cube.tdesign.theme-mode';
const LAYOUT_KEY = 'cube.tdesign.layout';
const DENSITY_KEY = 'cube.tdesign.density';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function read(key: string): string {
  try {
    return storage()?.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    /* 隐私模式下忽略 */
  }
}

/** 是否允许 auto 跟随系统 */
export function prefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** 读取主题偏好；缺省跟随系统 */
export function loadThemeMode(): ThemeMode {
  const value = read(THEME_KEY);
  return value === 'light' || value === 'dark' || value === 'auto' ? value : 'auto';
}

/** 是否已有用户主动选择的主题（未选择时允许应用站点默认值） */
export function hasThemeModePreference(): boolean {
  const value = read(THEME_KEY);
  return value === 'light' || value === 'dark' || value === 'auto';
}

/** 将皮肤设置的 DefaultTheme 归一为界面主题模式；system 映射为 auto */
export function normalizeDefaultTheme(value: unknown): ThemeMode | null {
  const text = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (text === 'auto' || text === 'system') return 'auto';
  if (text === 'light' || text === 'dark') return text;
  return null;
}

/** 保存主题偏好 */
export function saveThemeMode(mode: ThemeMode): void {
  write(THEME_KEY, mode);
}

/** 把三态主题解析为是否深色 */
export function resolveDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return prefersDark();
}

/** 读取布局；缺省左右布局 */
export function loadLayout(): LayoutMode {
  const value = read(LAYOUT_KEY);
  return value === 'top' || value === 'mix' || value === 'side' ? value : 'side';
}

/** 保存布局 */
export function saveLayout(layout: LayoutMode): void {
  write(LAYOUT_KEY, layout);
}

/** 读取密度；缺省标准 */
export function loadDensity(): DensityMode {
  return read(DENSITY_KEY) === 'compact' ? 'compact' : 'default';
}

/** 保存密度 */
export function saveDensity(density: DensityMode): void {
  write(DENSITY_KEY, density);
}

/** 应用布局与密度到文档根节点（样式表按 data-layout / data-density 生效） */
export function applyChrome(layout: LayoutMode, density: DensityMode, target?: HTMLElement | null): void {
  const el = target ?? (typeof document !== 'undefined' ? document.documentElement : null);
  if (!el) return;
  el.setAttribute('data-layout', layout);
  el.setAttribute('data-density', density);
}
