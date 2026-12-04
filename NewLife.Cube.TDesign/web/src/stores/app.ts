import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { applyDarkMode } from '@/utils/theme';
import {
  applyChrome,
  loadDensity,
  loadLayout,
  loadThemeMode,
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
    /** 设置主题三态并落盘、应用 */
    setThemeMode(mode: ThemeMode) {
      this.themeMode = mode;
      this.darkMode = resolveDark(mode);
      applyDarkMode(this.darkMode);
      saveThemeMode(mode);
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
  },
});
