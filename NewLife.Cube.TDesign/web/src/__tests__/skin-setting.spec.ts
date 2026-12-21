import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => ({
  default: { client: { get } },
  api: { client: { get } },
}));

import { useAppStore } from '@/stores/app';
import { hasTranslation, setLocale, translate } from '@/utils/i18n';
import { normalizeDefaultTheme } from '@/utils/uiPrefs';

const THEME_KEY = 'cube.tdesign.theme-mode';

function installBrowser(entries: Record<string, string> = {}, systemDark = false) {
  const store = new Map(Object.entries(entries));
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  };
  const attrs = new Map<string, string>();
  const documentElement = {
    setAttribute: (name: string, value: string) => void attrs.set(name, value),
    getAttribute: (name: string) => attrs.get(name) ?? null,
    removeAttribute: (name: string) => void attrs.delete(name),
  };
  const media = {
    matches: systemDark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  vi.stubGlobal('window', { localStorage, matchMedia: () => media });
  vi.stubGlobal('document', { documentElement });
  return { localStorage, attrs, media };
}

describe('TDesign 皮肤默认主题设置', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    get.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('归一化后端主题值，system 映射为 auto，非法值忽略', () => {
    expect(normalizeDefaultTheme('system')).toBe('auto');
    expect(normalizeDefaultTheme('auto')).toBe('auto');
    expect(normalizeDefaultTheme('DARK')).toBe('dark');
    expect(normalizeDefaultTheme(' light ')).toBe('light');
    expect(normalizeDefaultTheme('unknown')).toBeNull();
    expect(normalizeDefaultTheme(undefined)).toBeNull();
  });

  it('用户未选择主题时应用站点默认主题且不写入本地偏好', async () => {
    const { localStorage, attrs } = installBrowser();
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(get).toHaveBeenCalledWith('/api/Admin/TDesign');
    expect(store.themeMode).toBe('dark');
    expect(store.darkMode).toBe(true);
    expect(attrs.get('theme-mode')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('system 以 auto 模式跟随系统深色偏好', async () => {
    const { localStorage, attrs } = installBrowser({}, true);
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'system' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe('auto');
    expect(store.darkMode).toBe(true);
    expect(attrs.get('theme-mode')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('用户已手动选择主题时不被站点默认值覆盖', async () => {
    const { localStorage } = installBrowser({ [THEME_KEY]: 'light' });
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe('light');
    expect(store.darkMode).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });

  it('兼容直接返回配置对象与 PascalCase 字段', async () => {
    installBrowser();
    get.mockResolvedValue({ data: { DefaultTheme: 'light' } });
    const store = useAppStore();

    await store.fetchSkinSetting();

    expect(store.themeMode).toBe('light');
  });

  it('站点默认值不落盘，但用户手动切换仍会持久化', async () => {
    const { localStorage } = installBrowser();
    get.mockResolvedValue({ data: { code: 0, data: { defaultTheme: 'dark' } } });
    const store = useAppStore();

    await store.fetchSkinSetting();
    expect(localStorage.getItem(THEME_KEY)).toBeNull();

    store.setThemeMode('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');

    store.setThemeMode('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
  });

  it('读取设置失败不抛出，保持原主题且不重复请求', async () => {
    const { localStorage } = installBrowser({ [THEME_KEY]: 'dark' });
    get.mockRejectedValue(new Error('network'));
    const store = useAppStore();

    await expect(store.fetchSkinSetting()).resolves.toBeUndefined();
    await expect(store.fetchSkinSetting()).resolves.toBeUndefined();

    expect(store.themeMode).toBe('dark');
    expect(store.darkMode).toBe(true);
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('设置标题提供中英文文案', () => {
    installBrowser();
    setLocale('zh-CN');
    expect(translate('TDesign 皮肤设置')).toBe('TDesign 皮肤设置');
    setLocale('en-US');
    expect(hasTranslation('TDesign 皮肤设置')).toBe(true);
    expect(translate('TDesign 皮肤设置')).toBe('TDesign skin settings');
    setLocale('zh-CN');
  });
});
