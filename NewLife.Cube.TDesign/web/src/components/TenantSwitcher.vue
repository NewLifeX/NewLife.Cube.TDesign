<!--
  租户切换器：显示当前租户，列出可切换租户与“管理后台”（仅系统管理员），切换后刷新。
  仅在多租户开启且存在当前租户以外的可切换目标时渲染。
-->
<template>
  <t-dropdown v-if="hasTarget" :options="dropdownOptions" trigger="click" @click="onSelect">
    <t-button theme="default" variant="outline" size="small" class="tenant-switch" :loading="switching">
      <template #icon><building-icon /></template>
      {{ currentName }}
    </t-button>
  </t-dropdown>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BuildingIcon } from 'tdesign-icons-vue-next';
import { switchTenant, tenantSwitching } from '@/api/tenants';
import { useUserStore } from '@/stores/user';
import { isSwitchBusyError, isUnauthorizedError, tenantErrorMessage } from '@/utils/myTenants';

const userStore = useUserStore();
// 与“我的租户”页共用的切换锁：任一处切换进行中，所有入口都禁用
const switching = computed(() => tenantSwitching.value !== null);

const options = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return [];
  const list = [...(info.tenants ?? [])];
  // 系统管理员可进入管理后台（tenantId=0）
  if (info.isSystemAdmin && !list.some((item) => item.id === 0)) list.unshift({ id: 0, name: $t('管理后台') });
  return list;
});

const currentId = computed(() => userStore.userInfo?.tenantId ?? 0);

// 没有当前租户以外的可切换目标时不显示（普通用户只有一个租户）；管理员在租户内有“管理后台”可返回，仍显示
const hasTarget = computed(() => options.value.some((item) => item.id !== currentId.value));

const currentName = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return '';
  if (!info.tenantId) return $t('管理后台');
  return info.tenantName || info.tenantCode || $t('租户 {0}', info.tenantId);
});

const dropdownOptions = computed(() =>
  options.value.map((item) => ({
    content: `${item.name || item.code || item.id}${item.id === (userStore.userInfo?.tenantId ?? 0) ? $t('（当前）') : ''}`,
    value: `tenant:${item.id}`,
    disabled: switching.value || item.id === (userStore.userInfo?.tenantId ?? 0),
  })),
);

async function onSelect(data: { value?: string | number }) {
  const key = String(data.value ?? '');
  if (!key.startsWith('tenant:')) return;
  const tenantId = Number(key.slice('tenant:'.length));
  if (!Number.isFinite(tenantId) || tenantId === (userStore.userInfo?.tenantId ?? 0)) return;
  if (switching.value) return;
  try {
    // 租户专用请求：tenantId 走查询参数，成功后清掉本地旧租户编码，由服务端 Cookie 决定当前租户
    await switchTenant(tenantId);
    MessagePlugin.success($t('租户已切换'));
    window.location.reload();
  } catch (ex) {
    // 已有切换在进行：静默忽略，由进行中的那次负责结果
    if (isSwitchBusyError(ex)) return;
    // 专用请求不触发全局错误弹窗，这里按真实消息提示一次；401 交给全局未授权处理
    if (!isUnauthorizedError(ex)) MessagePlugin.error(tenantErrorMessage(ex, $t('切换租户失败')));
  }
}
</script>

<style scoped>
.tenant-switch {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
