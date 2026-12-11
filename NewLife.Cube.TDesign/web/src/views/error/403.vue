<template>
  <StatusPage code="403" :title="$t('没有访问权限')" :description="$t('当前账号没有访问该页面的权限。请联系管理员分配菜单或操作权限，或返回有权限的页面。')">
    <div class="status-tenant">
      <!-- 多租户：告诉用户当前租户，便于区分"权限不足"与"进错租户"。
           提示受 TenantDeniedTip 控制；切换入口只看有没有可切换目标，
           不能跟着提示一起藏，否则用户就没有换租户的出口了。 -->
      <p v-if="tenantHint" class="status-tenant-hint">{{ $t('当前租户') }}：{{ tenantHint }}</p>
      <div class="status-tenant-actions">
        <t-button v-if="canSwitchTenant" variant="outline" @click="router.push('/account/tenants')">{{ $t('切换租户') }}</t-button>
        <t-button theme="primary" @click="router.push('/home')">{{ $t('返回首页') }}</t-button>
        <t-button variant="outline" @click="router.back()">{{ $t('返回上一页') }}</t-button>
      </div>
    </div>
  </StatusPage>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import StatusPage from '@/components/StatusPage.vue';
import { useUserStore } from '@/stores/user';
import { canSwitchFromDenied, deniedTenantHint } from '@/utils/tenantDenied';

const router = useRouter();
const userStore = useUserStore();

// 提示与切换入口的判定抽到 utils/tenantDenied（提示受 TenantDeniedTip 控制，
// 切换入口不受它影响，否则关掉提示后用户就没有换租户的出口）
const tenantHint = computed(() => deniedTenantHint(userStore.userInfo));
const canSwitchTenant = computed(() => canSwitchFromDenied(userStore.userInfo));
</script>

<style scoped>
.status-tenant-actions {
  display: flex;
  gap: 8px;
  justify-content: center;
  flex-wrap: wrap;
}
.status-tenant-hint {
  margin-bottom: 12px;
  color: var(--td-text-color-secondary);
}
</style>
