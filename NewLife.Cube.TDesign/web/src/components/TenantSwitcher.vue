<!--
  租户切换器：显示当前租户，列出可切换租户与“管理后台”（仅系统管理员），切换后刷新。
  仅在多租户开启且用户有可选项时渲染。
-->
<template>
  <t-dropdown v-if="options.length" :options="dropdownOptions" trigger="click" @click="onSelect">
    <t-button theme="default" variant="outline" size="small" class="tenant-switch" :loading="switching">
      <template #icon><building-icon /></template>
      {{ currentName }}
    </t-button>
  </t-dropdown>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { BuildingIcon } from 'tdesign-icons-vue-next';
import { api } from '@/api';
import { useUserStore } from '@/stores/user';
import { saveTenant } from '@/utils/tenant';

const userStore = useUserStore();
const switching = ref(false);

const options = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return [];
  const list = [...(info.tenants ?? [])];
  // 系统管理员可进入管理后台（tenantId=0）
  if (info.isSystemAdmin && !list.some((item) => item.id === 0)) list.unshift({ id: 0, name: '管理后台' });
  return list;
});

const currentName = computed(() => {
  const info = userStore.userInfo;
  if (!info?.enableTenant) return '';
  if (!info.tenantId) return '管理后台';
  return info.tenantName || info.tenantCode || `租户 ${info.tenantId}`;
});

const dropdownOptions = computed(() =>
  options.value.map((item) => ({
    content: `${item.name || item.code || item.id}${item.id === (userStore.userInfo?.tenantId ?? 0) ? '（当前）' : ''}`,
    value: `tenant:${item.id}`,
    disabled: item.id === (userStore.userInfo?.tenantId ?? 0),
  })),
);

async function onSelect(data: { value?: string | number }) {
  const key = String(data.value ?? '');
  if (!key.startsWith('tenant:')) return;
  const tenantId = Number(key.slice('tenant:'.length));
  if (!Number.isFinite(tenantId) || tenantId === (userStore.userInfo?.tenantId ?? 0)) return;
  switching.value = true;
  try {
    const res = await api.user.switchTenant(tenantId);
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '切换租户失败');
      return;
    }
    const tenant = options.value.find((item) => item.id === tenantId);
    // 管理后台与未开启多租户时不带 X-Tenant
    saveTenant(tenantId === 0 ? '' : (tenant?.code ?? ''));
    MessagePlugin.success($t('租户已切换'));
    window.location.reload();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '切换租户失败');
  } finally {
    switching.value = false;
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
