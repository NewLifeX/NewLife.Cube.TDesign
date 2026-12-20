<!--
  系统管理入口：把共享包未封装、但现有端点已支持的特殊页聚合在一处。
  卡片按能力分组；后端未启用的能力在页面内以 403 说明降级。
-->
<template>
  <div class="admin-hub">
    <div class="page-head">
      <h2>{{ $t('系统管理') }}</h2>
      <p>{{ $t('角色权限、设置中心、文件管理与特殊页入口。数据与权限由后端接口校验。') }}</p>
    </div>

    <t-row :gutter="[16, 16]">
      <t-col v-for="group in groups" :key="group.title" :xs="12" :md="6">
        <t-card :title="$t(group.title)" :bordered="true" class="hub-card">
          <div class="entry-list">
            <button v-for="entry in group.entries" :key="entry.path" type="button" class="entry" @click="router.push(entry.path)">
              <component :is="entry.icon" class="entry-icon" />
              <span class="entry-text">
                <span class="entry-name">{{ $t(entry.name) }}</span>
                <span class="entry-desc">{{ $t(entry.desc) }}</span>
              </span>
            </button>
          </div>
        </t-card>
      </t-col>
    </t-row>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import {
  ChartIcon,
  DataBaseIcon,
  FileIcon,
  NotificationIcon,
  SecuredIcon,
  ServerIcon,
  SettingIcon,
  SystemSettingIcon,
  TimeIcon,
  UsergroupIcon,
} from 'tdesign-icons-vue-next';

const router = useRouter();

const groups = [
  {
    title: '权限与账号',
    entries: [
      { name: '角色权限树', desc: '菜单 × 权限位矩阵，保存权限掩码', path: '/admin/role-permission', icon: SecuredIcon },
      { name: '用户角色分配', desc: '主角色 + 角色组', path: '/admin/user-roles', icon: UsergroupIcon },
    ],
  },
  {
    title: '系统配置',
    entries: [
      { name: '设置中心', desc: '5 个单对象配置 + 4 个列表型配置', path: '/admin/settings', icon: SettingIcon },
      { name: '通知发送', desc: '发布通知、投递记录与模板', path: '/admin/notification-send', icon: NotificationIcon },
    ],
  },
  {
    title: '文件与数据',
    entries: [
      { name: '文件管理', desc: '浏览、上传、下载、压缩、解压、复制、移动', path: '/admin/files', icon: FileIcon },
      { name: '系统工具', desc: '数据库结构与备份、值集浏览、特殊页入口', path: '/admin/tools', icon: DataBaseIcon },
      { name: '数据库', desc: '表结构、执行 SQL（后端权限控制）', path: '/Admin/Db', icon: DataBaseIcon },
      { name: '模型', desc: 'XCode 模型与建表配置', path: '/Admin/XCode', icon: SystemSettingIcon },
      { name: '值集', desc: '枚举与列表型值集', path: '/Admin/Lov', icon: ChartIcon },
    ],
  },
  {
    title: '运行时',
    entries: [
      { name: '定时作业', desc: 'CronJob 调度与执行记录', path: '/Cube/CronJob', icon: TimeIcon },
      { name: '工作台部件', desc: 'Widget 部件配置', path: '/Cube/Widget', icon: ChartIcon },
      { name: '服务器信息', desc: '系统、会话、缓存、进程模块与程序集', path: '/Admin/Index/Main', icon: ServerIcon },
      { name: '接口型页面', desc: '无 /meta 控制器的降级说明与入口', path: '/admin/special', icon: SystemSettingIcon },
      { name: '消息中心', desc: '站内信列表、偏好与设备', path: '/notify', icon: NotificationIcon },
    ],
  },
];
</script>

<style scoped>
.admin-hub {
  max-width: var(--cube-content-max);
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
  color: var(--td-text-color-secondary);
  font-size: 13px;
}
.hub-card {
  height: 100%;
}
.entry-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.entry {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 8px;
  border: 0;
  border-radius: var(--td-radius-default, 3px);
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: inherit;
}
.entry:hover {
  background: var(--td-bg-color-container-hover);
}
.entry-icon {
  margin-top: 2px;
  color: var(--td-brand-color);
  flex-shrink: 0;
}
.entry-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.entry-name {
  font-size: 13px;
  font-weight: 600;
}
.entry-desc {
  font-size: 12px;
  color: var(--td-text-color-secondary);
  line-height: 1.5;
}
</style>
