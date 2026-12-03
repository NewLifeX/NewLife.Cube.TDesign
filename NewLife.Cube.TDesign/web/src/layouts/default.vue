<template>
  <t-layout class="layout" style="min-height: 100vh">
    <!-- Sidebar（宽屏） -->
    <t-aside v-if="!isNarrow" :width="appStore.collapsed ? '64px' : '232px'" style="transition: width .3s">
      <div class="logo">
        <img v-if="!appStore.collapsed && siteLogo" :src="siteLogo" class="logo-image" alt="" />
        <span v-else>{{ appStore.collapsed ? '魔' : siteName }}</span>
      </div>
      <div v-if="menuSearchEnabled && !appStore.collapsed" class="menu-search">
        <t-input v-model="menuKeyword" size="small" placeholder="搜索菜单 (Ctrl+K)" clearable>
          <template #prefix-icon><search-icon /></template>
        </t-input>
      </div>
      <t-menu
        :value="selectedKey"
        :collapsed="appStore.collapsed"
        :expand-mutex="false"
        @change="onMenuChange"
      >
        <MenuTree :menus="filteredMenus" />
      </t-menu>
    </t-aside>

    <!-- Sidebar（窄屏抽屉） -->
    <t-drawer v-model:visible="mobileMenu" placement="left" size="232px" :footer="false" :header="siteName">
      <div v-if="menuSearchEnabled" class="menu-search">
        <t-input v-model="menuKeyword" size="small" placeholder="搜索菜单" clearable>
          <template #prefix-icon><search-icon /></template>
        </t-input>
      </div>
      <t-menu :value="selectedKey" @change="onMenuChange">
        <MenuTree :menus="filteredMenus" />
      </t-menu>
    </t-drawer>

    <t-layout>
      <!-- Header -->
      <t-header class="layout-header">
        <div class="header-left">
          <t-button theme="default" variant="text" shape="square" @click="toggleSidebar">
            <template #icon>
              <menu-fold-icon v-if="!isNarrow && !appStore.collapsed" />
              <menu-unfold-icon v-else />
            </template>
          </t-button>
          <t-breadcrumb>
            <t-breadcrumb-item to="/home">首页</t-breadcrumb-item>
            <t-breadcrumb-item v-for="item in breadcrumb" :key="item">{{ item }}</t-breadcrumb-item>
          </t-breadcrumb>
        </div>

        <div class="header-right">
          <t-tooltip content="搜索菜单 (Ctrl+K)">
            <t-button v-if="menuSearchEnabled" theme="default" variant="text" shape="square" title="搜索菜单" @click="searchVisible = true">
              <template #icon><search-icon /></template>
            </t-button>
          </t-tooltip>
          <t-tooltip content="刷新当前页">
            <t-button theme="default" variant="text" shape="square" title="刷新当前页" @click="refreshPage">
              <template #icon><refresh-icon /></template>
            </t-button>
          </t-tooltip>
          <LanguageSwitch />
          <t-tooltip :content="appStore.darkMode ? '切换到浅色' : '切换到深色'">
            <t-button theme="default" variant="text" shape="square" :title="appStore.darkMode ? '切换到浅色' : '切换到深色'" @click="appStore.toggleDarkMode">
              <template #icon>
                <sunny-icon v-if="appStore.darkMode" />
                <moon-icon v-else />
              </template>
            </t-button>
          </t-tooltip>
          <t-dropdown :options="userDropdown" trigger="click" @click="onUserMenuClick">
            <t-button theme="default" variant="text" class="header-user">
              <t-avatar size="28px" :image="userStore.userInfo?.avatar || undefined">
                {{ (userStore.displayName || 'U').charAt(0) }}
              </t-avatar>
              <span class="header-user-name">{{ userStore.displayName }}</span>
            </t-button>
          </t-dropdown>
        </div>
      </t-header>

      <!-- Content -->
      <t-content class="layout-content">
        <div v-if="tabs.length > 1" class="tab-strip">
          <t-tag
            v-for="t in tabs"
            :key="t.id"
            :theme="t.id === activeTabId ? 'primary' : 'default'"
            :closable="t.closable"
            @click="activateTab(t)"
            @close="closeTabAndNavigate(t.id)"
          >
            {{ t.title }}
          </t-tag>
          <t-dropdown :options="tabActions" trigger="click" @click="onTabAction">
            <t-button theme="default" variant="text" size="small">更多</t-button>
          </t-dropdown>
        </div>
        <router-view />
      </t-content>
    </t-layout>

    <!-- 菜单搜索 -->
    <MenuSearch v-model="searchVisible" />

    <!-- AI 助手：登录后所有布局页面显示，组件内读取站点配置控制显隐 -->
    <AiAssistant />
  </t-layout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { MenuFoldIcon, MenuUnfoldIcon, MoonIcon, RefreshIcon, SearchIcon, SunnyIcon } from 'tdesign-icons-vue-next';
import {
  closeAllTabs,
  closeOtherTabs,
  closeTab,
  createTab,
  openTab,
  shouldAutoCollapseSidebar,
  type MenuItem,
  type TabItem,
} from '@newlifex/cube';
import MenuTree from '@/components/MenuTree.vue';
import MenuSearch from '@/components/MenuSearch.vue';
import LanguageSwitch from '@/components/LanguageSwitch.vue';
import AiAssistant from '@/components/AiAssistant.vue';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { api } from '@/api';
import { filterMenus, findMenuChain } from '@/utils/menu';
import { saveTenant } from '@/utils/tenant';

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();
const userStore = useUserStore();

const siteName = computed(() => appStore.siteConfig?.name || '魔方管理平台');
const siteLogo = computed(() => appStore.siteConfig?.logo || '');
const menuSearchEnabled = computed(() => appStore.siteConfig?.features?.menuSearch !== false);
const menuKeyword = ref('');
const filteredMenus = computed(() => filterMenus(userStore.menus as MenuItem[], menuKeyword.value));
const searchVisible = ref(false);

/** 搜索命中的分组节点，用于搜索时自动展开，避免结果被折叠隐藏 */
const keywordGroups = computed(() => {
  const keys: string[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      const children = (item.children ?? []) as MenuItem[];
      if (children.length) {
        keys.push('sub-' + item.id);
        walk(children);
      }
    }
  };
  walk(filteredMenus.value as MenuItem[]);
  return keys;
});

// ── 多标签页 ──
const tabs = ref<TabItem[]>([]);
const activeTabId = ref('');
const TABS_KEY = 'cube.tdesign.tabs';

function loadTabs() {
  try {
    const raw = localStorage.getItem(TABS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as TabItem[];
    if (Array.isArray(parsed)) tabs.value = parsed.filter((item) => item?.id && item?.fullPath);
  } catch {
    /* ignore */
  }
}

function saveTabs() {
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(tabs.value));
  } catch {
    /* ignore */
  }
}

function ensureHomeTab() {
  if (tabs.value.length) return;
  tabs.value = [createTab('/home', '/home', '首页')];
  activeTabId.value = tabs.value[0].id;
}

function syncTab() {
  const chain = findMenuChain(userStore.menus as MenuItem[], route.path);
  const title = chain.length ? chain[chain.length - 1].displayName || chain[chain.length - 1].name : (route.meta.title as string) || route.path;
  const tab = createTab(route.path, route.fullPath, title);
  tabs.value = openTab(tabs.value, tab);
  activeTabId.value = tab.id;
  saveTabs();
}

function activateTab(tab: TabItem) {
  if (tab.id === activeTabId.value) return;
  void router.push(tab.fullPath);
}

function closeTabAndNavigate(id: string) {
  const result = closeTab(tabs.value, id, activeTabId.value);
  tabs.value = result.tabs;
  saveTabs();
  if (result.nextActiveId) {
    activeTabId.value = result.nextActiveId;
    const next = tabs.value.find((t) => t.id === result.nextActiveId);
    if (next) void router.push(next.fullPath);
  }
}

function closeOthers() {
  tabs.value = closeOtherTabs(tabs.value, activeTabId.value);
  saveTabs();
}

function closeAll() {
  tabs.value = closeAllTabs(tabs.value);
  const home = tabs.value[0];
  if (home) {
    activeTabId.value = home.id;
    void router.push(home.fullPath);
  }
  saveTabs();
}

const tabActions = [
  { content: '关闭其它', value: 'others' },
  { content: '关闭全部', value: 'all' },
];

function onTabAction(data: { value?: string | number }) {
  if (data.value === 'others') closeOthers();
  else if (data.value === 'all') closeAll();
}

// ── 菜单与面包屑 ──
const selectedKey = computed(() => {
  const path = route.path.replace(/\/+$/, '');
  const chain = findMenuChain(userStore.menus as MenuItem[], path);
  const leaf = chain[chain.length - 1];
  const url = leaf?.url ?? path;
  return url.startsWith('/') ? url : `/${url}`;
});

const breadcrumb = computed(() => {
  const special: Record<string, string> = {
    '/home': '首页',
    '/account/profile': '个人资料',
    '/account/security': '安全设置',
  };
  if (special[route.path]) return [];
  const chain = findMenuChain(userStore.menus as MenuItem[], route.path);
  const names = chain.slice(1).map((item) => item.displayName || item.name);
  if (names.length) return names;
  return (route.meta.title as string) && route.path !== '/home' ? [route.meta.title as string] : [];
});

function onMenuChange(value: string) {
  if (value && !value.startsWith('sub-') && !value.startsWith('menu-')) {
    void router.push(value);
  }
}

/** 搜索时展开命中的分组，清空后回到当前路由所在链路 */
watch(menuKeyword, (value) => {
  if (!value.trim()) return;
  // TDesign 菜单默认展开全部子菜单，搜索过滤后无需额外展开
  void keywordGroups.value;
});

watch(
  () => route.fullPath,
  () => {
    syncTab();
    mobileMenu.value = false;
  },
);

// ── 用户菜单 / 租户 ──
const tenantOptions = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return [];
  const list = [...(info.tenants ?? [])];
  if (info.isSystemAdmin) list.unshift({ id: 0, name: '管理后台' } as (typeof list)[number]);
  return list;
});

const userDropdown = computed(() => {
  const options: Array<{ content: string; value: string }> = [
    { content: '个人资料', value: 'profile' },
    { content: '安全设置', value: 'security' },
  ];
  for (const tenant of tenantOptions.value) {
    options.push({
      content: `切换租户：${tenant.name || tenant.code}（${tenant.id === 0 ? '管理后台' : '租户'}）`,
      value: `tenant:${tenant.id}`,
    });
  }
  options.push({ content: '退出登录', value: 'logout' });
  return options;
});

async function onUserMenuClick(data: { value?: string | number }) {
  const key = String(data.value ?? '');
  if (key === 'profile') void router.push('/account/profile');
  else if (key === 'security') void router.push('/account/security');
  else if (key === 'logout') await handleLogout();
  else if (key.startsWith('tenant:')) {
    const tenantId = Number(key.slice('tenant:'.length));
    try {
      const res = await api.user.switchTenant(tenantId);
      if (res.code !== 0) {
        MessagePlugin.error(res.message || '切换租户失败');
        return;
      }
      const tenant = tenantOptions.value.find((item) => item.id === tenantId);
      saveTenant(tenant?.code ?? '');
      MessagePlugin.success('租户已切换');
      window.location.reload();
    } catch (ex) {
      MessagePlugin.error(ex instanceof Error ? ex.message : '切换租户失败');
    }
  }
}

async function handleLogout() {
  await userStore.logout();
  try {
    localStorage.removeItem(TABS_KEY);
  } catch {
    /* ignore */
  }
  await router.push('/login');
}

function refreshPage() {
  window.location.reload();
}

// ── 响应式 ──
const isNarrow = ref(false);
const mobileMenu = ref(false);
let autoCollapsed = false;

function toggleSidebar() {
  if (isNarrow.value) mobileMenu.value = true;
  else appStore.toggleCollapsed();
}

function syncResponsive() {
  const narrow = shouldAutoCollapseSidebar(window.innerWidth);
  isNarrow.value = narrow;
  if (narrow) {
    if (!appStore.collapsed) {
      appStore.collapsed = true;
      autoCollapsed = true;
    }
  } else {
    mobileMenu.value = false;
    if (autoCollapsed) {
      appStore.collapsed = false;
      autoCollapsed = false;
    }
  }
}

function onGlobalKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    if (!menuSearchEnabled.value) return;
    event.preventDefault();
    searchVisible.value = true;
  }
}

// ── 初始化 ──
async function init() {
  loadTabs();
  ensureHomeTab();
  syncResponsive();
  try {
    await appStore.fetchSiteConfig();
  } catch {
    /* 站点配置失败不阻塞 */
  }
  try {
    await userStore.fetchUserInfo();
    await userStore.fetchMenus();
  } catch {
    await router.push('/login');
  }
  syncTab();
}

onMounted(() => {
  void init();
  window.addEventListener('resize', syncResponsive);
  window.addEventListener('keydown', onGlobalKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', syncResponsive);
  window.removeEventListener('keydown', onGlobalKeydown);
});
</script>

<style scoped>
.layout {
  height: 100vh;
}
.layout .t-aside {
  border-right: 1px solid var(--td-component-border);
  background: var(--td-bg-color-container);
  overflow: hidden;
}
.logo {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  font-weight: bold;
  font-size: 16px;
  color: var(--td-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
}
.logo > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.logo-image {
  max-height: 32px;
  max-width: 180px;
}
.menu-search {
  padding: 4px 12px 8px;
}
.layout-header {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  border-bottom: 1px solid var(--td-component-border);
  background: var(--td-bg-color-container);
}
.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.header-user-name {
  margin-left: 8px;
}
.layout-content {
  padding: 16px;
  overflow: auto;
  background: var(--td-bg-color-page);
}
.tab-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
@media (max-width: 767px) {
  .layout-content {
    padding: 8px;
  }
  .header-user-name {
    display: none;
  }
}
</style>
