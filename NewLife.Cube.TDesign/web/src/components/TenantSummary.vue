<!--
  个人资料页的“我的租户”摘要：当前租户、加入的全部租户标签与查看全部入口。
  只在明确未开启多租户时隐藏；加载中显示加载态，加载失败只在摘要内提示并可重试，不影响资料表单。
-->
<template>
  <div v-if="visible" class="tenant-summary" data-testid="profile-tenants">
    <div class="summary-head">
      <span class="summary-title">{{ $t('我的租户') }}</span>
      <t-link theme="primary" data-testid="profile-tenants-all" @click="router.push('/account/tenants')">{{ $t('查看全部') }}</t-link>
    </div>

    <t-alert v-if="error" theme="error" :message="error" data-testid="profile-tenants-error">
      <template #operation>
        <span class="retry" data-testid="profile-tenants-retry" @click="load">{{ $t('重试') }}</span>
      </template>
    </t-alert>
    <div v-else-if="loading && !data" class="summary-muted" data-testid="profile-tenants-loading">{{ $t('正在加载租户…') }}</div>
    <template v-else-if="data">
      <div class="summary-line" data-testid="profile-current-tenant">
        <span class="summary-label">{{ $t('当前租户') }}</span>
        <t-tag theme="success" variant="light">{{ currentName }}</t-tag>
      </div>
      <div v-if="data.items.length" class="summary-tags" data-testid="profile-tenant-tags">
        <t-tag
          v-for="item in data.items"
          :key="item.tenantId"
          size="small"
          :theme="isCurrentTenant(item, data.currentTenantId) ? 'success' : disabledReasons(item).length ? 'default' : 'primary'"
          variant="light"
        >
          {{ tenantNameOf(item) }}{{ disabledReasons(item).length ? ` · ${$t(statusKeyOf(item))}` : '' }}
        </t-tag>
      </div>
      <div v-else class="summary-muted">{{ $t('你还没有加入任何租户') }}</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { fetchMyTenants } from '@/api/tenants';
import { useUserStore } from '@/stores/user';
import {
  disabledReasons,
  isCurrentTenant,
  isUnauthorizedError,
  resolveCurrentTenant,
  statusKeyOf,
  tenantErrorMessage,
  tenantNameOf,
  type TenantMembershipResult,
} from '@/utils/myTenants';

const router = useRouter();
const userStore = useUserStore();

// 初始即处于加载态：直达个人资料页时用户信息可能还没写入，不能因此先把摘要隐藏
const loading = ref(true);
const error = ref('');
const data = ref<TenantMembershipResult | null>(null);

// 只有明确未开启多租户才隐藏：以 /Auth/Tenants 的结果为准，结果未到时参考已写入的 /Auth/Info；
// 用户信息未知或租户接口还在请求中（加载态）、失败（带重试）都保持显示
const disabled = computed(() => (data.value ? !data.value.enableTenant : userStore.userInfo?.enableTenant === false));
const visible = computed(() => !disabled.value && (loading.value || !!error.value || !!data.value));

const currentName = computed(() => {
  if (!data.value) return '';
  const current = resolveCurrentTenant(data.value, userStore.userInfo);
  return current.isAdminConsole ? $t('管理后台') : current.name;
});

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await fetchMyTenants();
  } catch (ex) {
    data.value = null;
    // 401 由全局未授权处理跳转登录，摘要不再提示
    if (!isUnauthorizedError(ex)) error.value = tenantErrorMessage(ex, $t('加载租户失败'));
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.tenant-summary {
  margin-bottom: 16px;
  padding: 12px 16px;
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--td-radius-default);
}
.summary-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.summary-title {
  font-weight: 600;
}
.summary-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.summary-label,
.summary-muted {
  color: var(--td-text-color-secondary);
}
.summary-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.retry {
  cursor: pointer;
  color: var(--td-brand-color);
}
</style>
