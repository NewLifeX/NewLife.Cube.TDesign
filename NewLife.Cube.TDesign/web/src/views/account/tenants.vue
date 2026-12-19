<!--
  我的租户（/account/tenants）：展示当前用户加入的全部租户，包含停用成员关系与停用租户。
  数据来自 GET /Auth/Tenants，不依赖实体 /meta；是否可切换以后端 canSwitch 为准，
  系统管理员可返回管理后台（tenantId=0）。切换成功后整页刷新，由服务端 Cookie 决定当前租户。
  加载与切换失败只在页内展示后端真实消息，不走全局错误弹窗。
-->
<template>
  <div class="tenants-page">
    <UserNav />
    <t-card :title="$t('我的租户')" class="tenants-card">
      <template #actions>
        <t-space>
          <t-button variant="outline" @click="router.push('/account/profile')">{{ $t('返回个人资料') }}</t-button>
          <t-button variant="outline" :loading="loading" data-testid="tenants-refresh" @click="load">{{ $t('刷新') }}</t-button>
        </t-space>
      </template>

      <t-alert v-if="error" theme="error" :message="error" class="tenants-alert" data-testid="tenants-error">
        <template v-if="!data" #operation>
          <span class="retry" data-testid="tenants-retry" @click="load">{{ $t('重试') }}</span>
        </template>
      </t-alert>

      <t-loading :loading="loading && !data" size="small" style="width: 100%">
        <div v-if="loading && !data" class="tenants-placeholder">{{ $t('正在加载租户…') }}</div>

        <t-alert
          v-else-if="data && !data.enableTenant"
          theme="info"
          :message="$t('当前系统未开启多租户')"
          data-testid="tenants-disabled"
        />

        <template v-else-if="data">
          <div class="current-line" data-testid="current-tenant">
            <span class="current-label">{{ $t('当前租户') }}</span>
            <t-tag theme="success" variant="light">{{ currentName }}</t-tag>
          </div>

          <t-table
            :data="rows"
            :columns="columns"
            row-key="tenantId"
            bordered
            table-layout="auto"
            :empty="$t('你还没有加入任何租户')"
            data-testid="tenants-table"
          >
            <template #name="{ row }">
              <span class="tenant-name">{{ tenantNameOf(row) }}</span>
              <t-tag v-if="row.current" size="small" theme="success" variant="light" class="current-tag">{{ $t('当前租户') }}</t-tag>
            </template>
            <template #code="{ row }">{{ row.code || '-' }}</template>
            <template #roleNames="{ row }">{{ row.roleNames || '-' }}</template>
            <template #status="{ row }">
              <t-tag size="small" :theme="statusTheme(row)" variant="light" data-testid="tenant-status">
                {{ $t(statusKeyOf(row)) }}
              </t-tag>
            </template>
            <template #joinTime="{ row }">{{ formatJoinTime(row.joinTime) }}</template>
            <template #reason="{ row }">{{ row.reasons.map((item: string) => $t(item)).join('、') || '-' }}</template>
            <template #operations="{ row }">
              <t-space size="small" break-line>
                <t-link
                  theme="primary"
                  :data-testid="`members-tenant-${row.tenantId}`"
                  @click="openMembers(row)"
                >
                  {{ $t('成员管理') }}
                </t-link>
                <span v-if="row.current" class="muted">{{ $t('当前租户') }}</span>
                <t-button
                  v-else-if="row.switchable"
                  size="small"
                  theme="primary"
                  variant="text"
                  :loading="switchingId === row.tenantId"
                  :disabled="switchingId !== null"
                  :data-testid="`switch-tenant-${row.tenantId}`"
                  @click="onSwitch(row.tenantId)"
                >
                  {{ $t('切换租户') }}
                </t-button>
                <span v-else class="muted">{{ $t('不可切换') }}</span>
              </t-space>
            </template>
          </t-table>

          <div v-if="data.isSystemAdmin" class="admin-line">
            <t-alert v-if="data.currentTenantId === 0" theme="info" :message="$t('当前位于管理后台')" data-testid="tenants-in-admin" />
            <t-button
              v-else-if="returnToAdmin"
              theme="primary"
              variant="outline"
              :loading="switchingId === 0"
              :disabled="switchingId !== null"
              data-testid="tenant-return-admin"
              @click="onSwitch(0)"
            >
              {{ $t('返回管理后台') }}
            </t-button>
          </div>
        </template>
      </t-loading>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { fetchMyTenants, switchTenant, tenantSwitching } from '@/api/tenants';
import { useUserStore } from '@/stores/user';
import UserNav from '@/components/UserNav.vue';
import {
  canSwitchTenant,
  disabledReasons,
  formatJoinTime,
  isCurrentTenant,
  isSwitchBusyError,
  isUnauthorizedError,
  resolveCurrentTenant,
  showReturnToAdmin,
  statusKeyOf,
  tenantErrorMessage,
  tenantNameOf,
  type TenantMembership,
  type TenantMembershipResult,
} from '@/utils/myTenants';

/** 状态标签配色：启用为绿；停用但后端仍允许切换（管理员）为橙，其余为灰 */
function statusTheme(row: TenantMembership): 'success' | 'warning' | 'default' {
  if (disabledReasons(row).length === 0) return 'success';
  return row.canSwitch ? 'warning' : 'default';
}

const router = useRouter();
const userStore = useUserStore();

const loading = ref(false);
const error = ref('');
const data = ref<TenantMembershipResult | null>(null);
// 与顶栏切换器共用的切换锁：进行中禁用全部切换入口
const switchingId = computed(() => tenantSwitching.value);
let loadSeq = 0;

const columns = computed(() => [
  { colKey: 'name', title: $t('租户'), minWidth: 180 },
  { colKey: 'code', title: $t('编码'), width: 140 },
  { colKey: 'roleNames', title: $t('角色'), minWidth: 140 },
  { colKey: 'status', title: $t('状态'), width: 100, align: 'center' as const },
  { colKey: 'joinTime', title: $t('加入时间'), width: 170 },
  { colKey: 'reason', title: $t('停用原因'), minWidth: 140 },
  { colKey: 'operations', title: $t('操作'), width: 190, align: 'center' as const },
]);

const rows = computed(() => {
  const result = data.value;
  if (!result) return [];
  return result.items.map((item) => ({
    ...item,
    current: isCurrentTenant(item, result.currentTenantId),
    switchable: canSwitchTenant(item, result.currentTenantId),
    reasons: disabledReasons(item),
  }));
});

const returnToAdmin = computed(() => (data.value ? showReturnToAdmin(data.value) : false));

const currentName = computed(() => {
  if (!data.value) return '';
  const current = resolveCurrentTenant(data.value, userStore.userInfo);
  return current.isAdminConsole ? $t('管理后台') : current.name;
});

async function load() {
  const seq = ++loadSeq;
  loading.value = true;
  error.value = '';
  try {
    const result = await fetchMyTenants();
    if (seq === loadSeq) data.value = result;
  } catch (ex) {
    if (seq !== loadSeq) return;
    data.value = null;
    // 401 由全局未授权处理跳转登录，页面不再提示
    if (!isUnauthorizedError(ex)) error.value = tenantErrorMessage(ex, $t('加载租户失败'));
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

async function onSwitch(tenantId: number) {
  if (switchingId.value !== null) return;
  error.value = '';
  try {
    await switchTenant(tenantId);
    MessagePlugin.success($t('租户已切换'));
    window.location.reload();
  } catch (ex) {
    // 已有切换在进行：静默忽略，由进行中的那次负责结果
    if (isSwitchBusyError(ex)) return;
    if (!isUnauthorizedError(ex)) error.value = tenantErrorMessage(ex, $t('切换租户失败'));
  }
}

/**
 * 进入该租户的成员管理（SPA-63r）。
 *
 * 独立的成员管理页按用户模糊搜索后加入，并把租户编号与名称带到页面；
 * 页内同时给出「查看租户关系列表」入口（`/Admin/TenantUser?tenantId=`，新增表单由查询参数预填）。
 *
 * @param row 租户行
 */
function openMembers(row: { tenantId: number; name?: string }) {
  void router.push({
    path: '/account/tenant-members',
    query: { tenantId: String(row.tenantId), ...(row.name ? { name: row.name } : {}) },
  });
}

onMounted(load);
</script>

<style scoped>
.tenants-page {
  padding: 0 16px 16px;
}
.tenants-card {
  max-width: 1100px;
  margin: 0 auto;
}
.tenants-alert {
  margin-bottom: 12px;
}
.retry {
  cursor: pointer;
  color: var(--td-brand-color);
}
.tenants-placeholder {
  padding: 24px 0;
  text-align: center;
  color: var(--td-text-color-secondary);
}
.current-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.current-label {
  color: var(--td-text-color-secondary);
}
.current-tag {
  margin-left: 8px;
}
.muted {
  color: var(--td-text-color-placeholder);
}
.admin-line {
  margin-top: 16px;
}
</style>
