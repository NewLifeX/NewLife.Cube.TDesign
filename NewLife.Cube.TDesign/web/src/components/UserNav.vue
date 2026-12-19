<script setup lang="ts">
/**
 * 用户导航（UserNav）— 本人账户区与“管理员查看某个用户”上下文的统一入口。
 *
 * - 本人账户区：资料 / 账号安全 / 我的租户；
 * - 系统管理员查看指定用户：资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录；
 * - 非系统管理员不通过查询参数生成指向他人的上下文；目标摘要失败只回退为“用户 #编号”。
 *
 * 业务规则在 `utils/userNav.ts`；本组件只负责渲染、目标用户摘要与路由切换。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  BuildingIcon,
  ChevronLeftIcon,
  FileIcon,
  KeyIcon,
  LinkIcon,
  LockOnIcon,
  NotificationIcon,
  TimeIcon,
  UserIcon,
} from 'tdesign-icons-vue-next';
import type { Component } from 'vue';
import { useUserStore } from '@/stores/user';
import { api } from '@/api';
import { translate } from '@/utils/i18n';
import { buildUserNavModel, type UserNavIcon, type UserNavModel } from '@/utils/userNav';

defineOptions({ name: 'UserNav' });

const route = useRoute();
const userStore = useUserStore();

const ICONS: Record<UserNavIcon, Component> = {
  user: UserIcon,
  lock: LockOnIcon,
  building: BuildingIcon,
  link: LinkIcon,
  key: KeyIcon,
  clock: TimeIcon,
  document: FileIcon,
  bell: NotificationIcon,
};

const model = computed<UserNavModel | null>(() =>
  buildUserNavModel({
    path: route.path,
    query: route.query as Record<string, unknown>,
    params: route.params as Record<string, unknown>,
    currentUserId: Number(userStore.userInfo?.id) || 0,
    isSystemAdmin: userStore.userInfo?.isSystemAdmin === true,
    enableTenant: userStore.userInfo?.enableTenant === true,
  }),
);

const userListPath = '/Admin/User';
const targetUser = ref<Record<string, unknown> | null>(null);
const targetLoading = ref(false);
let targetRequestSeq = 0;

/** 目标姓名是可选增强：失败、无权或不存在都只回退“用户 #编号”，不阻断导航。 */
watch(
  () => (model.value?.kind === 'user' ? model.value.targetId : 0),
  async (targetId) => {
    const seq = ++targetRequestSeq;
    targetUser.value = null;
    targetLoading.value = false;
    if (!targetId || model.value?.kind !== 'user') return;

    targetLoading.value = true;
    try {
      const res = await api.page.getDetail<Record<string, unknown>>('/Admin/User', targetId);
      if (seq !== targetRequestSeq) return;
      targetUser.value = res?.data ?? null;
    } catch {
      if (seq === targetRequestSeq) targetUser.value = null;
    } finally {
      if (seq === targetRequestSeq) targetLoading.value = false;
    }
  },
  { immediate: true },
);

const targetTitle = computed(() => {
  const name = String(targetUser.value?.displayName || targetUser.value?.name || '').trim();
  if (name) return name;
  return translate('用户 #{0}', model.value?.targetId ?? '');
});

const targetSubtitle = computed(() => {
  const info = targetUser.value;
  const account = String(info?.name || '').trim();
  const role = String(info?.roleNames || info?.roleName || '').trim();
  return [account ? `@${account}` : '', role].filter(Boolean).join(' · ');
});

const targetInitial = computed(() => Array.from(targetTitle.value.trim())[0]?.toUpperCase() || '#');

/** 横向溢出时才显示右侧渐隐，滚到尽头即消失。 */
const scroller = ref<HTMLElement | null>(null);
const showFade = ref(false);

function updateScrollState() {
  const el = scroller.value;
  showFade.value = !!el && el.scrollWidth - el.clientWidth - el.scrollLeft > 2;
}

watch(model, () => void nextTick(updateScrollState));
onMounted(() => {
  updateScrollState();
  window.addEventListener('resize', updateScrollState);
});
onBeforeUnmount(() => window.removeEventListener('resize', updateScrollState));
</script>

<template>
  <nav
    v-if="model"
    class="user-nav"
    :class="[`is-${model.kind}`, { 'is-loading': targetLoading }]"
    :aria-label="$t('用户导航')"
    :aria-busy="targetLoading ? 'true' : undefined"
    :data-user-nav-kind="model.kind"
    :data-target-id="model.targetId || undefined"
    data-testid="user-nav"
  >
    <div v-if="model.kind === 'user'" class="user-nav-context">
      <RouterLink
        class="user-nav-back"
        :to="userListPath"
        :title="$t('返回用户列表')"
        :aria-label="$t('返回用户列表')"
        data-testid="user-nav-back"
      >
        <chevron-left-icon />
      </RouterLink>
      <span class="user-nav-avatar" aria-hidden="true">{{ targetInitial }}</span>
      <div class="user-nav-target-copy">
        <span class="user-nav-eyebrow">{{ $t('管理员查看') }}</span>
        <strong class="user-nav-target-name" :title="targetTitle" data-testid="user-nav-target-name">{{ targetTitle }}</strong>
        <span v-if="targetSubtitle" class="user-nav-target-meta" :title="targetSubtitle">{{ targetSubtitle }}</span>
      </div>
      <span class="user-nav-id" :aria-label="`#${model.targetId}`">#{{ model.targetId }}</span>
    </div>
    <div v-else class="user-nav-account-label">
      <span class="user-nav-account-icon" aria-hidden="true"><user-icon /></span>
      <span class="user-nav-account-copy">
        <span class="user-nav-eyebrow">{{ $t('我的账户') }}</span>
        <strong>{{ $t('账号中心') }}</strong>
      </span>
    </div>

    <div class="user-nav-scrollwrap" :class="{ 'has-fade': showFade }">
      <div ref="scroller" class="user-nav-scroll" role="list" tabindex="0" :aria-label="$t('用户导航')" @scroll="updateScrollState">
        <RouterLink
          v-for="item in model.items"
          :key="item.key"
          :to="{ path: item.path, query: item.query }"
          class="user-nav-item"
          :class="{ 'is-active': item.active }"
          :aria-current="item.active ? 'page' : undefined"
          :data-user-nav-key="item.key"
          role="listitem"
        >
          <component :is="ICONS[item.icon]" class="user-nav-item-icon" aria-hidden="true" />
          <span>{{ $t(item.labelKey) }}</span>
        </RouterLink>
      </div>
    </div>
  </nav>
</template>

<style scoped>
.user-nav {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  box-sizing: border-box;
  margin-bottom: 12px;
  padding: 6px 10px 6px 8px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--cube-radius);
  background: var(--td-bg-color-container);
}

.user-nav.is-account {
  gap: 8px;
  padding: 4px 8px;
}

.user-nav-context {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 0 1 auto;
  max-width: 100%;
  padding-right: 12px;
  border-right: 1px solid var(--td-component-border);
}

.user-nav-back {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--td-radius-default);
  color: var(--td-text-color-secondary);
  text-decoration: none;
}

.user-nav-back:hover {
  color: var(--td-brand-color);
  background: var(--td-brand-color-1);
}

.user-nav-back:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 1px;
}

.user-nav-avatar {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: var(--td-radius-default);
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
  font-size: 14px;
  font-weight: 650;
  line-height: 1;
}

.user-nav-target-copy,
.user-nav-account-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  line-height: 1.35;
}

.user-nav-target-copy {
  flex: 0 1 auto;
  max-width: 220px;
}

.user-nav-eyebrow {
  color: var(--td-text-color-secondary);
  font-size: 10.5px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.user-nav-target-name,
.user-nav-account-copy strong {
  overflow: hidden;
  color: var(--td-text-color-primary);
  font-size: 13px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-nav-target-meta {
  overflow: hidden;
  color: var(--td-text-color-secondary);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-nav-id {
  display: inline-flex;
  align-items: center;
  height: 22px;
  flex: none;
  padding: 0 7px;
  border-radius: var(--td-radius-round);
  background: var(--td-bg-color-secondarycontainer);
  color: var(--td-text-color-secondary);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.user-nav-account-label {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  padding: 0 10px 0 2px;
  border-right: 1px solid var(--td-component-border);
}

.user-nav-account-icon {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: var(--td-radius-default);
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
}

.user-nav-scrollwrap {
  position: relative;
  display: flex;
  flex: 1 1 280px;
  min-width: 0;
}

.user-nav-scrollwrap.has-fade::after {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 28px;
  pointer-events: none;
  border-radius: var(--cube-radius);
  background: linear-gradient(to right, transparent, var(--td-bg-color-container));
}

.user-nav-scroll {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 1px 2px;
  scrollbar-width: none;
  scroll-snap-type: x proximity;
}

.user-nav-scroll::-webkit-scrollbar {
  display: none;
}

.user-nav-scroll:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 1px;
}

.user-nav-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  flex: none;
  box-sizing: border-box;
  padding: 0 11px;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: var(--td-radius-default);
  color: var(--td-text-color-secondary);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  scroll-snap-align: start;
}

.user-nav-item:hover {
  background: var(--td-bg-color-container-hover);
  color: var(--td-text-color-primary);
}

.user-nav-item:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 1px;
}

.user-nav-item.is-active {
  border-bottom-color: var(--td-brand-color);
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
  font-weight: 650;
}

.user-nav-item-icon {
  flex: none;
  font-size: 14px;
  color: var(--td-text-color-secondary);
}

.user-nav-item.is-active .user-nav-item-icon {
  color: var(--td-brand-color);
}

@media (max-width: 760px) {
  .user-nav {
    flex-wrap: wrap;
    row-gap: 8px;
    align-items: stretch;
  }

  .user-nav-account-label {
    display: none;
  }

  .user-nav-context {
    flex: 1 1 100%;
    padding-right: 0;
    border-right: 0;
  }

  .user-nav-target-copy {
    max-width: none;
  }

  .user-nav-scrollwrap {
    flex-basis: 100%;
  }

  .user-nav.is-account {
    flex-wrap: nowrap;
  }

  .user-nav.is-account .user-nav-scrollwrap {
    flex: 1 1 auto;
  }
}
</style>
