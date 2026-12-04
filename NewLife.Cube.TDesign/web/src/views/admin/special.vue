<!--
  接口型特殊页入口（H-06）：数据库、模型、值集、定时作业、工作台部件与通知发送。
  这些页面没有 /meta 或不是实体页，统一在此说明用途与权限，并提供现有端点入口。
-->
<template>
  <div class="special-page">
    <div class="page-head">
      <h2>{{ $t('特殊页入口') }}</h2>
      <p>{{ $t('以下页面由接口型控制器提供，不走实体 /meta。无权限或后端未启用时由目标页给出说明，不白屏。') }}</p>
    </div>

    <t-table :data="entries" :columns="columns" row-key="path" bordered>
      <template #name="{ row }">
        <div class="entry-name">
          <component :is="row.icon" class="entry-icon" />
          <span>{{ row.name }}</span>
        </div>
      </template>
      <template #kind="{ row }">
        <t-tag size="small" variant="light">{{ row.kind }}</t-tag>
      </template>
      <template #endpoint="{ row }">
        <code class="endpoint">{{ row.endpoint }}</code>
      </template>
      <template #operations="{ row }">
        <t-link theme="primary" @click="open(row)">{{ $t('打开') }}</t-link>
      </template>
    </t-table>

    <t-alert
      theme="info"
      class="degrade-tip"
      :message="$t('降级约定：目标控制器缺少 /meta 时显示「页面暂不支持」说明页；权限不足时由后端 403 与全局提示兜底。')"
    />
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import {
  ChartIcon,
  DataBaseIcon,
  NotificationIcon,
  SettingIcon,
  SystemSettingIcon,
  TimeIcon,
} from 'tdesign-icons-vue-next';

interface SpecialEntry {
  name: string;
  kind: string;
  endpoint: string;
  path: string;
  desc?: string;
  icon: unknown;
}

const router = useRouter();

const entries: SpecialEntry[] = [
  { name: '数据库', kind: '接口型', endpoint: '/api/Admin/Db', path: '/Admin/Db', icon: DataBaseIcon },
  { name: '模型', kind: '配置型', endpoint: '/api/Admin/XCode', path: '/Admin/XCode', icon: SystemSettingIcon },
  { name: '值集', kind: '实体型', endpoint: '/api/Admin/Lov', path: '/Admin/Lov', icon: ChartIcon },
  { name: '定时作业', kind: '实体型', endpoint: '/api/Cube/CronJob', path: '/Cube/CronJob', icon: TimeIcon },
  { name: '工作台部件', kind: '实体型', endpoint: '/api/Cube/Widget', path: '/Cube/Widget', icon: ChartIcon },
  { name: '通知发送', kind: '接口型', endpoint: '/api/Admin/NotificationSend/*', path: '/admin/notification-send', icon: NotificationIcon },
  { name: '设置中心', kind: '配置型', endpoint: '/api/Admin/{Core,Sys,Star,XCode,Cube}', path: '/admin/settings', icon: SettingIcon },
];

const columns = [
  { colKey: 'name', title: '页面', width: 200 },
  { colKey: 'kind', title: '类型', width: 110, align: 'center' as const },
  { colKey: 'endpoint', title: '端点', minWidth: 320 },
  { colKey: 'operations', title: '操作', width: 100, align: 'center' as const },
];

function open(row: SpecialEntry) {
  void router.push(row.path);
}
</script>

<style scoped>
.special-page {
  max-width: 1100px;
  margin: 0 auto;
}
.page-head {
  margin-bottom: 16px;
}
.page-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.page-head p {
  margin: 0;
  max-width: 820px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.entry-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.entry-icon {
  color: var(--td-brand-color);
}
.endpoint {
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12px;
  color: var(--td-text-color-secondary);
}
.degrade-tip {
  margin-top: 16px;
}
</style>
