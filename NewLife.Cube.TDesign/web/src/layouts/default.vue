<!--
  默认布局：56px 顶栏 + 232/64 侧栏
  - 布局三态：左右（side）/ 上下（top，顶栏菜单）/ 混合（mix，顶栏根菜单 + 侧栏子菜单）
  - 多标签：sessionStorage 恢复，首页不可关，支持刷新与关闭其它/全部
  - 租户切换、通知铃铛、外观设置、语言与用户菜单
-->
<template>
  <t-layout class="layout" :class="`layout-${appStore.layout}`">
    <!-- 侧栏（左右 / 混合） -->
    <t-aside v-if="showAside" class="cube-aside" :width="appStore.collapsed ? '64px' : '232px'">
      <div class="logo">
        <img v-if="!appStore.collapsed && siteLogo" :src="siteLogo" class="logo-image" alt="" />
        <span v-else>{{ appStore.collapsed ? '魔' : siteName }}</span>
      </div>
      <div v-if="menuSearchEnabled && !appStore.collapsed" class="menu-search">
        <t-input v-model="menuKeyword" size="small" :placeholder="$t('搜索菜单 (Ctrl+K)')" clearable>
          <template #prefix-icon><search-icon /></template>
        </t-input>
      </div>
      <t-menu
        :value="selectedKey"
        :collapsed="appStore.collapsed"
        :expanded="expandedKeys"
        :expand-mutex="false"
        @change="onMenuChange"
        @expand="(value: any[]) => (expandedKeys = value)"
      >
        <MenuTree :menus="sideMenus" />
      </t-menu>
    </t-aside>

    <!-- 抽屉侧栏（窄屏） -->
    <t-drawer v-model:visible="mobileMenu" placement="left" size="232px" :footer="false" :header="siteName">
      <div v-if="menuSearchEnabled" class="menu-search">
        <t-input v-model="menuKeyword" size="small" :placeholder="$t('搜索菜单')" clearable>
          <template #prefix-icon><search-icon /></template>
        </t-input>
      </div>
      <t-menu :value="selectedKey" :expanded="expandedKeys" @change="onMenuChange" @expand="(value: any[]) => (expandedKeys = value)">
        <MenuTree :menus="filteredMenus" />
      </t-menu>
    </t-drawer>

    <t-layout class="layout-main">
      <!-- 顶栏 -->
      <t-header class="layout-header">
        <div class="header-left">
          <t-button
            v-if="appStore.layout !== 'top'"
            theme="default"
            variant="text"
            shape="square"
            :aria-label="$t('切换侧栏')"
            @click="toggleSidebar"
          >
            <template #icon>
              <menu-fold-icon v-if="!isNarrow && !appStore.collapsed" />
              <menu-unfold-icon v-else />
            </template>
          </t-button>

          <!-- 上下布局：完整菜单；混合布局：根菜单 -->
          <t-head-menu
            v-if="appStore.layout !== 'side' && !isNarrow"
            :value="headMenuValue"
            theme="light"
            class="head-menu"
            @change="onHeadMenuChange"
          >
            <template v-if="appStore.layout === 'top'">
              <MenuTree :menus="filteredMenus" group-mode="inline" />
            </template>
            <template v-else>
              <t-menu-item v-for="root in topMenuList" :key="'root-' + root.id" :value="'root-' + root.id">
                {{ translate(root.displayName || root.name) }}
              </t-menu-item>
            </template>
          </t-head-menu>

          <t-breadcrumb v-if="appStore.layout === 'side' || isNarrow" class="header-breadcrumb">
            <t-breadcrumb-item to="/home">{{ $t('首页') }}</t-breadcrumb-item>
            <t-breadcrumb-item v-for="item in breadcrumb" :key="item">{{ item }}</t-breadcrumb-item>
          </t-breadcrumb>
        </div>

        <div class="header-right">
          <TenantSwitcher />
          <t-tooltip :content="$t('搜索菜单 (Ctrl+K)')">
            <t-button v-if="menuSearchEnabled" theme="default" variant="text" shape="square" :aria-label="$t('搜索菜单')" @click="searchVisible = true">
              <template #icon><search-icon /></template>
            </t-button>
          </t-tooltip>
          <t-tooltip :content="$t('刷新当前页')">
            <t-button theme="default" variant="text" shape="square" :aria-label="$t('刷新当前页')" @click="refreshCurrentTab">
              <template #icon><refresh-icon /></template>
            </t-button>
          </t-tooltip>
          <NotificationBell />
          <LanguageSwitch />
          <t-tooltip :content="appStore.darkMode ? '切换到浅色' : '切换到深色'">
            <t-button
              theme="default"
              variant="text"
              shape="square"
              :aria-label="appStore.darkMode ? '切换到浅色' : '切换到深色'"
              @click="appStore.toggleDarkMode"
            >
              <template #icon>
                <sunny-icon v-if="appStore.darkMode" />
                <moon-icon v-else />
              </template>
            </t-button>
          </t-tooltip>
          <t-tooltip :content="$t('外观与语言')">
            <t-button theme="default" variant="text" shape="square" :aria-label="$t('外观与语言')" @click="settingsVisible = true">
              <template #icon><setting-icon /></template>
            </t-button>
          </t-tooltip>

          <t-dropdown :options="userDropdown" trigger="click" @click="onUserMenuClick">
            <t-button theme="default" variant="text" class="header-user">
              <t-avatar size="28px" :image="userStore.userInfo?.avatar || undefined">
                {{ (userStore.displayName || 'U').charAt(0) }}
              </t-avatar>
              <span class="header-user-name">{{ userStore.displayName }}</span>
              <t-tag v-if="userRole" size="small" variant="light" class="header-role">{{ $t(userRole) }}</t-tag>
            </t-button>
          </t-dropdown>
        </div>
      </t-header>

      <!-- 内容 -->
      <t-content class="layout-content">
        <div class="content-inner">
          <div v-if="tabs.length > 1" class="tab-strip">
            <t-tag
              v-for="t in tabs"
              :key="t.id"
              :theme="t.id === activeTabId ? 'primary' : 'default'"
              :closable="t.closable"
              class="tab-item"
              role="tab"
              :aria-selected="t.id === activeTabId"
              aria-haspopup="menu"
              tabindex="0"
              @click="activateTab(t)"
              @close="closeTabAndNavigate(t.id)"
              @contextmenu="tabMenu?.open($event, t)"
              @keydown="handleTabKeydown($event, t)"
            >
              {{ t.title }}
            </t-tag>
            <t-dropdown :options="tabActions" trigger="click" @click="onTabAction">
              <t-button theme="default" variant="text" size="small" :aria-label="$t('标签操作')">
                <template #icon><more-icon /></template>
              </t-button>
            </t-dropdown>
          </div>
          <TabContextMenu ref="tabMenu" :tabs="tabs" @select="onTabMenuSelect" />
          <router-view :key="viewKey" />
        </div>
      </t-content>
    </t-layout>

    <MenuSearch v-model="searchVisible" />
    <AppSettings v-model="settingsVisible" />
    <AiAssistant />
  </t-layout>
</template>

<script setup lang="ts">
import { computed, h, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  CloseCircleIcon,
  CloseIcon,
  HomeIcon,
  LogoutIcon,
  MenuFoldIcon,
  MenuUnfoldIcon,
  MinusCircleIcon,
  MoonIcon,
  MoreIcon,
  RefreshIcon,
  SearchIcon,
  SettingIcon,
  SunnyIcon,
  SystemSettingIcon,
  UserSettingIcon,
} from 'tdesign-icons-vue-next';
import {
  closeAllTabs,
  closeOtherTabs,
  closeTab,
  createTab,
  isHomePath,
  openTab,
  type MenuItem,
  type TabItem,
} from '@newlifex/cube';
import MenuTree from '@/components/MenuTree.vue';
import MenuSearch from '@/components/MenuSearch.vue';
import LanguageSwitch from '@/components/LanguageSwitch.vue';
import AppSettings from '@/components/AppSettings.vue';
import TenantSwitcher from '@/components/TenantSwitcher.vue';
import NotificationBell from '@/components/NotificationBell.vue';
import AiAssistant from '@/components/AiAssistant.vue';
import TabContextMenu from '@/components/TabContextMenu.vue';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { filterMenus, findMenuByUrl, findMenuChain, mixSideMenus, normalizeRouteUrl, topMenus } from '@/utils/menu';
import { translate } from '@/utils/i18n';
import { getTabMenuState, type TabMenuAction } from '@/utils/tabMenu';
import { canSwitchTenant, saveTenant } from '@/utils/tenant';
import { clearTokenRefreshSession } from '@/utils/tokenRefresh';

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();
const userStore = useUserStore();

const siteName = computed(() => {
  const full = appStore.siteConfig?.name || translate('魔方管理平台');
  // 侧栏品牌只显示产品名，皮肤标识留在登录页与关于信息里，避免 240px 侧栏被截断
  return full.replace(/（[^）]*）|\([^)]*\)/g, '').trim() || full;
});
const siteLogo = computed(() => appStore.siteConfig?.logo || '');
const menuSearchEnabled = computed(() => appStore.siteConfig?.features?.menuSearch !== false);
const userRole = computed(() => userStore.userInfo?.roleName || '');
const menuKeyword = ref('');
const filteredMenus = computed(() => filterMenus(userStore.menus as MenuItem[], menuKeyword.value));
const searchVisible = ref(false);
const settingsVisible = ref(false);

// ── 外观布局 ──
const isNarrow = ref(false);
const mobileMenu = ref(false);
const showAside = computed(() => !isNarrow.value && appStore.layout !== 'top');
const topMenuList = computed(() => topMenus(userStore.menus as MenuItem[]));
const mixRootId = ref<number | null>(null);
const sideMenus = computed(() => {
  if (appStore.layout !== 'mix') return filteredMenus.value;
  const list = mixSideMenus(userStore.menus as MenuItem[], mixRootId.value);
  return menuKeyword.value ? filterMenus(list, menuKeyword.value) : list;
});

// ── 展开的菜单分组 ──
function collectSubKeys(items: MenuItem[], result: string[] = []): string[] {
  for (const item of items) {
    if (item.children?.length) {
      result.push('sub-' + item.id);
      collectSubKeys(item.children as MenuItem[], result);
    }
  }
  return result;
}
const expandedKeys = ref<string[]>([]);
watch(
  () => [sideMenus.value, menuKeyword.value],
  () => {
    // 搜索时展开命中分组，否则展开当前链路所在分组
    const chain = findMenuChain(userStore.menus as MenuItem[], route.path);
    const keys = collectSubKeys(menuKeyword.value ? filteredMenus.value : sideMenus.value);
    for (const item of chain) if (item.children?.length) keys.push('sub-' + item.id);
    expandedKeys.value = Array.from(new Set(keys));
  },
  { immediate: true },
);

// ── 多标签（sessionStorage 恢复） ──
const tabs = ref<TabItem[]>([]);
const activeTabId = ref('');
const viewKey = ref(0);
const tabMenu = ref<InstanceType<typeof TabContextMenu> | null>(null);
const TABS_KEY = 'cube.tdesign.tabs';

function loadTabs() {
  try {
    const raw = sessionStorage.getItem(TABS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as TabItem[];
    if (Array.isArray(parsed)) tabs.value = parsed.filter((item) => item?.id && item?.fullPath);
  } catch {
    /* ignore */
  }
}

function saveTabs() {
  try {
    sessionStorage.setItem(TABS_KEY, JSON.stringify(tabs.value));
  } catch {
    /* ignore */
  }
}

function ensureHomeTab() {
  if (tabs.value.length) return;
  tabs.value = [createTab('/home', '/home', translate('首页'))];
  activeTabId.value = tabs.value[0].id;
}

/** 解析页签标题：菜单页取菜单链路末级显示名，自建页取路由 meta 本地化标题 */
function resolveTabTitle(path: string, fullPath?: string): string {
  const target = path || '';
  if (!isCustomPath(target)) {
    const chain = findMenuChain(userStore.menus as MenuItem[], target);
    if (chain.length) return translate(chain[chain.length - 1].displayName || chain[chain.length - 1].name);
  }
  const resolved = router.resolve(fullPath || target);
  return translate(String(resolved.meta.title || target));
}

/** 菜单加载或语言切换后，统一刷新已打开页签的标题（包括从 sessionStorage 恢复的旧标题） */
function refreshTabTitles() {
  if (!tabs.value.length) return;
  let changed = false;
  tabs.value = tabs.value.map((tab) => {
    const title = resolveTabTitle(tab.path, tab.fullPath);
    if (title && title !== tab.title) {
      changed = true;
      return { ...tab, title };
    }
    return tab;
  });
  if (changed) saveTabs();
}

function syncTab() {
  // 皮肤自建页面（首页/账号/通知/系统管理）没有对应菜单，直接使用路由标题；
  // 首页标签固定为 /home，避免带查询参数时重复生成不可关闭的首页标签
  const home = isHomePath(route.path);
  const tab = createTab(
    home ? '/home' : route.path,
    home ? '/home' : route.fullPath,
    resolveTabTitle(route.path, route.fullPath),
  );
  tabs.value = openTab(tabs.value, tab);
  activeTabId.value = tab.id;
  saveTabs();
}

/** 皮肤自建路由：没有菜单项，不参与菜单链路/高亮 */
function isCustomPath(path: string): boolean {
  // 注意区分大小写：/Admin/User 是实体页，/admin/* 才是皮肤自建页
  const target = path || '';
  return target === '/home' || target.startsWith('/account/') || target === '/notify' || target === '/admin' || target.startsWith('/admin/');
}

function activateTab(tab: TabItem) {
  if (tab.id === activeTabId.value) return;
  void router.push(tab.fullPath);
}

/** 刷新目标标签：先切到目标（若尚未激活），再重建路由视图，不刷新整页 */
async function refreshTab(tab: TabItem) {
  if (!tabs.value.some((item) => item.id === tab.id)) return;
  if (tab.id !== activeTabId.value) {
    try {
      await router.push(tab.fullPath);
    } catch {
      /* 导航被取消时仍刷新当前视图 */
    }
  }
  viewKey.value += 1;
}

/** 关闭目标标签；仅当关闭的是当前标签时才跳到下一个标签 */
async function closeTabTarget(tab: TabItem) {
  if (!tab.closable || !tabs.value.some((item) => item.id === tab.id)) return;
  const wasActive = tab.id === activeTabId.value;
  const result = closeTab(tabs.value, tab.id, activeTabId.value);
  tabs.value = result.tabs;
  saveTabs();
  if (!wasActive) return;
  activeTabId.value = result.nextActiveId ?? tabs.value[0]?.id ?? '';
  const next = tabs.value.find((t) => t.id === activeTabId.value);
  if (next) await router.push(next.fullPath);
  else {
    ensureHomeTab();
    await router.push('/home');
  }
}

function closeTabAndNavigate(id: string) {
  const tab = tabs.value.find((item) => item.id === id);
  if (tab) void closeTabTarget(tab);
}

/** 关闭目标标签以外的全部可关闭标签；目标不是当前标签时切到目标 */
async function closeOthersTarget(tab: TabItem) {
  if (!tabs.value.some((item) => item.id === tab.id)) return;
  if (!getTabMenuState(tabs.value, tab.id).closeOthers) return;
  tabs.value = closeOtherTabs(tabs.value, tab.id);
  saveTabs();
  if (activeTabId.value !== tab.id || !tabs.value.some((item) => item.id === activeTabId.value)) {
    activeTabId.value = tab.id;
    await router.push(tab.fullPath);
  }
}

/** 关闭全部可关闭标签并回到首页（固定标签保留） */
async function closeAllTabsAndNavigate() {
  if (!tabs.value.some((item) => item.closable)) return;
  tabs.value = closeAllTabs(tabs.value);
  if (!tabs.value.length) {
    ensureHomeTab();
  }
  saveTabs();
  const home = tabs.value.find((item) => item.id === activeTabId.value) ?? tabs.value[0];
  if (!home) return;
  activeTabId.value = home.id;
  await router.push(home.fullPath);
}

const tabActions = computed(() => {
  const state = getTabMenuState(tabs.value, activeTabId.value);
  return [
    {
      content: translate('刷新当前页'),
      value: 'refresh',
      disabled: !state.refresh,
      prefixIcon: () => h(RefreshIcon, { 'aria-hidden': 'true' }),
    },
    {
      content: translate('关闭当前'),
      value: 'close',
      disabled: !state.close,
      prefixIcon: () => h(CloseIcon, { 'aria-hidden': 'true' }),
    },
    {
      content: translate('关闭其他'),
      value: 'closeOthers',
      disabled: !state.closeOthers,
      prefixIcon: () => h(MinusCircleIcon, { 'aria-hidden': 'true' }),
    },
    {
      content: translate('关闭全部'),
      value: 'closeAll',
      disabled: !state.closeAll,
      prefixIcon: () => h(CloseCircleIcon, { 'aria-hidden': 'true' }),
    },
  ];
});

function onTabAction(data: { value?: string | number }) {
  const action = String(data.value ?? '') as TabMenuAction;
  const tab = tabs.value.find((item) => item.id === activeTabId.value);
  if (tab) void applyTabMenuAction(action, tab);
}

/** 执行页签菜单动作；再次校验可用状态，防止已置灰的动作被执行 */
async function applyTabMenuAction(action: TabMenuAction, tab: TabItem) {
  const state = getTabMenuState(tabs.value, tab.id);
  const enabled =
    action === 'refresh'
      ? state.refresh
      : action === 'close'
        ? state.close
        : action === 'closeOthers'
          ? state.closeOthers
          : state.closeAll;
  if (!enabled) return;
  switch (action) {
    case 'refresh':
      await refreshTab(tab);
      break;
    case 'close':
      await closeTabTarget(tab);
      break;
    case 'closeOthers':
      await closeOthersTarget(tab);
      break;
    case 'closeAll':
      await closeAllTabsAndNavigate();
      break;
  }
}

function onTabMenuSelect(action: TabMenuAction, tab: TabItem) {
  void applyTabMenuAction(action, tab);
}

/** 页签键盘操作：Enter/Space 激活，Shift+F10 或菜单键打开右键菜单 */
function handleTabKeydown(event: KeyboardEvent, tab: TabItem) {
  if (event.target !== event.currentTarget) return;
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    void tabMenu.value?.open(event, tab);
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    activateTab(tab);
  }
}

/** 刷新当前页：重新挂载路由视图，不整页刷新 */
async function refreshCurrentTab() {
  const active = tabs.value.find((item) => item.id === activeTabId.value);
  if (active) await refreshTab(active);
  else viewKey.value += 1;
}

// ── 菜单与面包屑 ──
const selectedKey = computed(() => {
  const path = route.path.replace(/\/+$/, '');
  if (isCustomPath(path)) return path;
  const chain = findMenuChain(userStore.menus as MenuItem[], path);
  const leaf = chain[chain.length - 1];
  const url = leaf?.url ?? path;
  return url.startsWith('/') ? url : `/${url}`;
});

const headMenuValue = computed(() => {
  if (appStore.layout === 'top') return selectedKey.value;
  const root = mixRootId.value ?? findMenuChain(userStore.menus as MenuItem[], route.path)[0]?.id;
  return root ? `root-${root}` : '';
});

const breadcrumb = computed(() => {
  const special: Record<string, string> = {
    '/home': translate('首页'),
    '/account/profile': translate('个人资料'),
    '/account/security': translate('安全设置'),
    '/account/tenants': translate('我的租户'),
    '/notify': translate('消息中心'),
    '/admin': translate('系统管理'),
  };
  if (special[route.path]) return [];
  if (isCustomPath(route.path)) return route.meta.title ? [translate(String(route.meta.title))] : [];
  const chain = findMenuChain(userStore.menus as MenuItem[], route.path);
  const names = chain.slice(1).map((item) => translate(item.displayName || item.name));
  if (names.length) return names;
  return route.meta.title && route.path !== '/home' ? [translate(String(route.meta.title))] : [];
});

function navigateTo(url: string, newWindow?: boolean) {
  if (!url) return;
  const normalized = normalizeRouteUrl(url);
  if (!normalized) return;
  if (newWindow || /^https?:/i.test(normalized)) window.open(normalized, '_blank', 'noopener,noreferrer');
  else void router.push(normalized);
}

function onMenuChange(value: string) {
  if (!value || value.startsWith('sub-') || value.startsWith('menu-')) return;
  const item = findMenuByUrl(userStore.menus as MenuItem[], value);
  navigateTo(item?.url || value, item?.newWindow);
}

/** 顶栏/混合布局点击：混合布局只切换根菜单并跳转第一个叶子 */
function onHeadMenuChange(value: string) {
  if (String(value).startsWith('root-')) {
    const rootId = Number(String(value).slice(5));
    mixRootId.value = rootId;
    const root = topMenus(userStore.menus as MenuItem[]).find((item) => item.id === rootId);
    if (!root) return;
    const leaf = (root.children?.length ? findFirstLeaf(root.children as MenuItem[]) : root) ?? root;
    const url = leaf.url || root.url;
    if (url) navigateTo(url, leaf.newWindow ?? root.newWindow);
    return;
  }
  onMenuChange(String(value));
}

function findFirstLeaf(items: MenuItem[]): MenuItem | undefined {
  for (const item of items) {
    if (item.visible === false) continue;
    if (item.children?.length) {
      const child = findFirstLeaf(item.children as MenuItem[]);
      if (child) return child;
    } else if (item.url) return item;
  }
  return undefined;
}

watch(
  () => route.fullPath,
  () => {
    // 混合布局：根据当前路由的根菜单同步顶栏选中项；自建路由不参与
    if (appStore.layout === 'mix' && !isCustomPath(route.path)) {
      const root = findMenuChain(userStore.menus as MenuItem[], route.path)[0];
      if (root) mixRootId.value = root.id;
    }
    syncTab();
    mobileMenu.value = false;
  },
);

// ── 用户菜单 ──
const userDropdown = computed(() => {
  const options: Array<{ content: string; value: string }> = [
    { content: translate('工作台'), value: 'home' },
    { content: translate('个人资料'), value: 'profile' },
    { content: translate('安全设置'), value: 'security' },
    ...(userStore.userInfo?.enableTenant ? [{ content: translate('我的租户'), value: 'tenants' }] : []),
    { content: translate('系统管理'), value: 'admin' },
    { content: translate('退出登录'), value: 'logout' },
  ];
  return options;
});

async function onUserMenuClick(data: { value?: string | number }) {
  const key = String(data.value ?? '');
  if (key === 'home') void router.push('/home');
  else if (key === 'profile') void router.push('/account/profile');
  else if (key === 'security') void router.push('/account/security');
  else if (key === 'tenants') void router.push('/account/tenants');
  else if (key === 'admin') void router.push('/admin');
  else if (key === 'logout') await handleLogout();
}

async function handleLogout() {
  const canSwitch = canSwitchTenant(userStore.userInfo);
  await userStore.logout();
  clearTokenRefreshSession();
  // 可切换多个租户的用户退出后不沿用上次租户，下次登录显式选择或走默认租户
  if (canSwitch) saveTenant('');
  try {
    sessionStorage.removeItem(TABS_KEY);
  } catch {
    /* ignore */
  }
  await router.push('/login');
}

// ── 响应式 ──
function toggleSidebar() {
  if (isNarrow.value) mobileMenu.value = true;
  else appStore.toggleCollapsed();
}

function syncResponsive() {
  const narrow = window.innerWidth <= 992;
  isNarrow.value = narrow;
  if (narrow) mobileMenu.value = false;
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
    await appStore.fetchSkinSetting();
  } catch {
    /* 皮肤设置失败不阻塞 */
  }
  try {
    await userStore.fetchUserInfo();
    await userStore.fetchMenus();
  } catch {
    await router.push('/login');
  }
  refreshTabTitles();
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
.cube-aside {
  border-right: 1px solid var(--td-component-border);
  background: var(--td-bg-color-container);
  overflow: hidden;
  transition: width 0.3s;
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
.layout-main {
  min-width: 0;
}
.layout-header {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 16px;
  border-bottom: 1px solid var(--td-component-border);
  background: var(--td-bg-color-container);
}
.header-left,
.header-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.header-left {
  flex: 1;
  overflow: hidden;
}
.head-menu {
  min-width: 0;
  background: transparent;
}
.header-breadcrumb {
  margin-left: 4px;
  white-space: nowrap;
}
.header-user-name {
  margin-left: 8px;
}
.header-role {
  margin-left: 6px;
}
.layout-content {
  padding: 16px;
  overflow: auto;
  background: var(--td-bg-color-page);
}
.content-inner {
  max-width: var(--cube-content-max);
  margin: 0 auto;
  min-width: 0;
}
.tab-strip {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 8px;
  margin-bottom: 12px;
  overflow-x: auto;
  padding-bottom: 2px;
}
.tab-item {
  cursor: pointer;
  flex: 0 0 auto;
}
@media (max-width: 992px) {
  .layout-header {
    padding: 0 8px;
  }
  .header-breadcrumb {
    display: none;
  }
}
@media (max-width: 700px) {
  .layout-content {
    padding: 8px;
  }
  .header-user-name,
  .header-role {
    display: none;
  }
  .header-right {
    gap: 2px;
  }
}
</style>