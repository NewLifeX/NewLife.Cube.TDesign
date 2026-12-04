<!--
  顶栏通知铃铛：未读数（99+）、最近消息、全部已读、查看全部与实时状态。
  实时连接由通知 Store 统一维护：SSE 票据优先，失败降级为轮询。
-->
<template>
  <t-popup trigger="click" placement="bottom-right" :show-arrow="false" @visible-change="onVisibleChange">
    <t-badge :count="store.unread" :max-count="99" :offset="[-2, 2]">
      <t-button theme="default" variant="text" shape="square" :aria-label="$t('消息通知')">
        <template #icon><notification-icon /></template>
      </t-button>
    </t-badge>
    <template #content>
      <div class="bell-panel">
        <div class="bell-header">
          <span class="bell-title">{{ $t('消息通知') }}</span>
          <span class="bell-status" :class="{ online: store.realtime }">
            {{ store.realtime ? '实时' : '轮询' }}
          </span>
        </div>
        <div v-if="!store.recent.length" class="bell-empty">
          <t-empty size="small" :description="$t('暂无未读消息')" />
        </div>
        <ul v-else class="bell-list">
          <li v-for="item in store.recent" :key="item.id" class="bell-item" @click="openItem(item)">
            <div class="bell-item-head">
              <span class="bell-item-title">{{ item.title || '新消息' }}</span>
              <t-tag v-if="item.level && item.level !== 'Info'" size="small" variant="light" :theme="levelTheme(item.level)">
                {{ item.level }}
              </t-tag>
            </div>
            <div class="bell-item-content">{{ item.content }}</div>
            <div class="bell-item-time">{{ item.createTime || '' }}</div>
          </li>
        </ul>
        <div class="bell-actions">
          <t-link theme="primary" @click="router.push('/notify')">{{ $t('查看全部') }}</t-link>
          <t-link :disabled="!store.hasUnread" @click="markAll">{{ $t('全部已读') }}</t-link>
        </div>
      </div>
    </template>
  </t-popup>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { NotificationIcon } from 'tdesign-icons-vue-next';
import { useNotificationStore, type NotificationItem } from '@/stores/notification';

const router = useRouter();
const store = useNotificationStore();

function levelTheme(level: string): 'primary' | 'success' | 'warning' | 'danger' | 'default' {
  const text = (level || '').toLowerCase();
  if (text === 'error' || text === 'urgent') return 'danger';
  if (text === 'warning') return 'warning';
  if (text === 'success') return 'success';
  return 'primary';
}

function onVisibleChange(visible: boolean) {
  if (visible) {
    void store.refreshUnread();
    void store.loadRecent();
  }
}

async function openItem(item: NotificationItem) {
  try {
    if (!item.read) await store.markRead(item);
  } catch {
    /* 已读失败不阻断跳转 */
  }
  if (item.link) {
    if (/^https?:/i.test(item.link)) window.location.assign(item.link);
    else void router.push(item.link);
  }
}

async function markAll() {
  try {
    const count = await store.markAllRead();
    MessagePlugin.success(count ? `已读 ${count} 条` : '已全部读完');
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
  }
}

onMounted(() => {
  void store.start();
});

onBeforeUnmount(() => store.stop());
</script>

<style scoped>
.bell-panel {
  width: 320px;
  padding: 4px;
}
.bell-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
}
.bell-title {
  font-weight: 600;
  font-size: 14px;
}
.bell-status {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
.bell-status.online {
  color: var(--td-success-color);
}
.bell-empty {
  padding: 12px 0;
}
.bell-list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 320px;
  overflow-y: auto;
}
.bell-item {
  padding: 8px;
  border-radius: var(--td-radius-default, 3px);
  cursor: pointer;
}
.bell-item:hover {
  background: var(--td-bg-color-container-hover);
}
.bell-item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.bell-item-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bell-item-content {
  margin-top: 2px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.bell-item-time {
  margin-top: 2px;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
.bell-actions {
  display: flex;
  justify-content: space-between;
  padding: 8px;
  border-top: 1px solid var(--td-component-stroke);
}
</style>
