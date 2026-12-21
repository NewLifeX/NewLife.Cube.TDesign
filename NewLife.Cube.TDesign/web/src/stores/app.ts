import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { applyDarkMode } from '@/utils/theme';
import {
  applyChrome,
  hasThemeModePreference,
  loadDensity,
  loadLayout,
  loadThemeMode,
  normalizeDefaultTheme,
  resolveDark,
  saveDensity,
  saveLayout,
  saveThemeMode,
  type DensityMode,
  type LayoutMode,
  type ThemeMode,
} from '@/utils/uiPrefs';

/** 系统深色变化监听器；auto 模式下跟随系统 */
let systemThemeQuery: MediaQueryList | null = null;
let systemThemeListener: ((event: MediaQueryListEvent) => void) | null = null;

export const useAppStore = defineStore('app', {
  state: () => {
    const themeMode = loadThemeMode();
    const layout = loadLayout();
    const density = loadDensity();
    return {
      collapsed: false,
      themeMode: themeMode as ThemeMode,
      darkMode: resolveDark(themeMode),
      layout: layout as LayoutMode,
      density: density as DensityMode,
      skinSettingLoaded: false,
      siteConfig: null as SiteConfig | null,
    };
  },
  getters: {
    siteTitle: (state) => state.siteConfig?.name || '魔方管理平台',
    /** 顶栏布局时不显示侧边栏 */
    showSidebar: (state) => state.layout !== 'top',
  },
  actions: {
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
    },
    /** 设置主题三态并应用；persist=false 用于站点默认值，不写入本地偏好 */
    setThemeMode(mode: ThemeMode, persist = true) {
      this.themeMode = mode;
      this.darkMode = resolveDark(mode);
      applyDarkMode(this.darkMode);
      if (persist) saveThemeMode(mode);
      this.watchSystemTheme();
    },
    /** 深/浅两态快捷切换 */
    toggleDarkMode() {
      this.setThemeMode(this.darkMode ? 'light' : 'dark');
    },
    /** 兼容旧调用名 */
    toggleDark() {
      this.toggleDarkMode();
    },
    /** 切换布局并落盘、应用 */
    setLayout(layout: LayoutMode) {
      this.layout = layout;
      applyChrome(layout, this.density);
      saveLayout(layout);
    },
    /** 切换密度并落盘、应用 */
    setDensity(density: DensityMode) {
      this.density = density;
      applyChrome(this.layout, density);
      saveDensity(density);
    },
    /** 初始化外观：应用持久化值并监听系统主题 */
    initChrome() {
      this.darkMode = resolveDark(this.themeMode);
      applyDarkMode(this.darkMode);
      applyChrome(this.layout, this.density);
      this.watchSystemTheme();
    },
    /** auto 模式跟随系统深浅变化 */
    watchSystemTheme() {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      if (systemThemeQuery && systemThemeListener) systemThemeQuery.removeEventListener?.('change', systemThemeListener);
      systemThemeQuery = null;
      systemThemeListener = null;
      if (this.themeMode !== 'auto') return;
      systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
      systemThemeListener = (event) => {
        this.darkMode = event.matches;
        applyDarkMode(this.darkMode);
      };
      systemThemeQuery.addEventListener?.('change', systemThemeListener);
    },
    async fetchSiteConfig() {
      const res = await api.site.getSite();
      if (res.data) this.siteConfig = res.data;
    },
    /** 读取皮肤专属设置，仅当用户尚未手动选择主题时应用站点默认明暗主题 */
    async fetchSkinSetting() {
      if (this.skinSettingLoaded) return;
      this.skinSettingLoaded = true;
      try {
        const res = await api.client.get('/api/Admin/TDesign');
        const body = res?.data as Record<string, unknown> | undefined;
        const inner = (body?.data ?? body ?? {}) as Record<string, unknown>;
        const mode = normalizeDefaultTheme(inner.defaultTheme ?? inner.DefaultTheme);
        if (mode && !hasThemeModePreference()) this.setThemeMode(mode, false);
      } catch {
        /* 皮肤设置读取失败沿用浏览器主题偏好，不阻塞页面 */
      }
    },
  },
});
