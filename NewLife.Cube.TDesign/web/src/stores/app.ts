import { defineStore } from 'pinia';
import type { SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { applyDarkMode, loadDarkMode, saveDarkMode } from '@/utils/theme';

export const useAppStore = defineStore('app', {
  state: () => ({
    collapsed: false,
    darkMode: loadDarkMode(),
    siteConfig: null as SiteConfig | null,
  }),
  getters: {
    siteTitle: (state) => state.siteConfig?.name || '魔方管理平台',
  },
  actions: {
    toggleCollapsed() {
      this.collapsed = !this.collapsed;
    },
    toggleDarkMode() {
      this.darkMode = !this.darkMode;
      applyDarkMode(this.darkMode);
      saveDarkMode(this.darkMode);
    },
    /** 兼容旧调用名 */
    toggleDark() {
      this.toggleDarkMode();
    },
    async fetchSiteConfig() {
      const res = await api.site.getSite();
      if (res.data) this.siteConfig = res.data;
    },
  },
});
