<!--
  租户成员管理（SPA-63r）：按用户模糊搜索后加入租户，并可启用/停用/移除成员。
  入口来自「我的租户」列表行；租户编号取路由查询参数 tenantId，缺失时给出说明而不白屏。
  保护规则（租户管理员/本人）由后端判定，前端只做提示性禁用。
-->
<template>
  <div class="tenant-members-page" data-testid="tenant-members">
    <t-card :title="$t('成员管理') + (tenantName ? ` - ${tenantName}` : '')" class="members-card">
      <template #actions>
        <t-space>
          <t-button variant="outline" data-testid="members-back" @click="router.push('/account/tenants')">
            {{ $t('返回我的租户') }}
          </t-button>
          <t-button variant="outline" :loading="loading" data-testid="members-refresh" @click="load">{{ $t('刷新') }}</t-button>
          <t-button
            v-if="tenantId"
            variant="outline"
            data-testid="members-relationships"
            @click="router.push({ path: '/Admin/TenantUser', query: { tenantId: String(tenantId) } })"
          >
            {{ $t('租户关系列表') }}
          </t-button>
        </t-space>
      </template>

      <t-alert v-if="!tenantId" theme="warning" :message="$t('缺少租户编号，请从「我的租户」进入成员管理')" data-testid="members-no-tenant" />
      <t-alert v-if="error" theme="error" :message="error" class="page-alert" data-testid="members-error" />

      <template v-if="tenantId">
        <!-- 加入成员：按用户模糊搜索（/Cube/UserSearch），选中后带角色加入 -->
        <div class="add-card" data-testid="members-add">
          <div class="add-row">
            <t-select
              v-model="userId"
              :options="userOptions"
              :loading="searching"
              filterable
              clearable
              :filter="() => true"
              :placeholder="$t('按用户名/昵称搜索用户')"
              class="user-select"
              data-testid="members-user-select"
              @search="onUserSearch"
            />
            <t-select
              v-model="roleIds"
              :options="roleOptions"
              multiple
              filterable
              clearable
              :placeholder="$t('选择角色')"
              class="role-select"
              data-testid="members-role-select"
            />
            <!-- 一次性提交表单新增：用户 + 角色，租户编号由当前页作用域带入 -->
            <t-button theme="primary" :loading="acting" data-testid="members-add-submit" @click="onAdd">
              {{ $t('加入租户') }}
            </t-button>
            <!-- 查询参数预填新增表单：租户编号直接从路由带过去，省去手工选择 -->
            <t-button
              variant="outline"
              data-testid="members-add-form"
              @click="openAddForm"
            >
              {{ $t('新增关系（预填租户）') }}
            </t-button>
          </div>
        </div>

        <t-table
          :data="members"
          :columns="columns"
          :loading="loading"
          row-key="id"
          bordered
          :empty="$t('该租户暂无成员')"
          data-testid="members-table"
        >
          <template #enable="{ row }">
            <t-tag size="small" :theme="row.enable ? 'success' : 'default'" variant="light">
              {{ row.enable ? $t('启用') : $t('停用') }}
            </t-tag>
          </template>
          <template #operations="{ row }">
            <t-space size="small">
              <t-link theme="primary" :data-testid="`members-toggle-${row.id}`" @click="onToggle(row)">
                {{ row.enable ? $t('停用') : $t('启用') }}
              </t-link>
              <t-link theme="danger" :data-testid="`members-remove-${row.id}`" @click="onRemove(row)">
                {{ $t('移除') }}
              </t-link>
            </t-space>
          </template>
        </t-table>
      </template>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import {
  addTenantMember,
  fetchTenantMembers,
  fetchTenantRoles,
  removeTenantMember,
  searchUsers,
  tenantMemberError,
  toggleTenantMember,
  type TenantMemberRow,
  type TenantRoleOption,
} from '@/api/tenantMembers';
import { normalizeTenantId } from '@/utils/pageScope';

const route = useRoute();
const router = useRouter();

/** 租户名称：优先路由查询参数（从「我的租户」带过来），否则空 */
const tenantName = ref(String(route.query.name ?? '').trim());
const tenantId = computed(() => normalizeTenantId(route.query.tenantId));

const members = ref<TenantMemberRow[]>([]);
const roles = ref<TenantRoleOption[]>([]);
const userId = ref<number | undefined>();
const roleIds = ref<number[]>([]);
const userOptions = ref<Array<{ label: string; value: number }>>([]);
const loading = ref(false);
const searching = ref(false);
const acting = ref(false);
const error = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const roleOptions = computed(() => roles.value.map((role) => ({ label: role.name || `#${role.id}`, value: role.id })));

const columns = [
  { colKey: 'userName', title: $t('用户'), minWidth: 180 },
  { colKey: 'roleNames', title: $t('角色'), minWidth: 180 },
  { colKey: 'enable', title: $t('状态'), width: 100, align: 'center' as const },
  { colKey: 'joinedAt', title: $t('加入时间'), width: 180 },
  { colKey: 'operations', title: $t('操作'), width: 160, align: 'center' as const },
];

/**
 * 加载成员与角色：两者独立，任一失败不影响另一部分展示，错误分别提示。
 */
async function load() {
  if (!tenantId.value) return;
  loading.value = true;
  error.value = '';
  const [membersResult, rolesResult] = await Promise.allSettled([
    fetchTenantMembers(tenantId.value),
    fetchTenantRoles(tenantId.value),
  ]);
  if (membersResult.status === 'fulfilled') members.value = membersResult.value;
  else {
    members.value = [];
    error.value = $t('成员列表加载失败：{0}', tenantMemberError(membersResult.reason));
  }
  if (rolesResult.status === 'fulfilled') roles.value = rolesResult.value;
  else {
    roles.value = [];
    MessagePlugin.warning($t('角色列表加载失败：{0}', tenantMemberError(rolesResult.reason)));
  }
  loading.value = false;
}

/**
 * 用户模糊搜索（防抖）。
 *
 * @param keyword 关键字
 */
function onUserSearch(keyword: string) {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    searching.value = true;
    try {
      userOptions.value = await searchUsers((keyword ?? '').trim(), tenantId.value);
    } catch {
      userOptions.value = [];
    } finally {
      searching.value = false;
    }
  }, 300);
}

/** 加入成员：未选用户时提示，成功后刷新列表 */
async function onAdd() {
  if (!tenantId.value) return;
  if (!userId.value) {
    MessagePlugin.warning($t('请先选择用户'));
    return;
  }
  acting.value = true;
  error.value = '';
  try {
    await addTenantMember(tenantId.value, userId.value, roleIds.value);
    MessagePlugin.success($t('已加入租户'));
    userId.value = undefined;
    roleIds.value = [];
    await load();
  } catch (ex) {
    error.value = tenantMemberError(ex);
    MessagePlugin.error(error.value);
  } finally {
    acting.value = false;
  }
}

/**
 * 启用/停用成员。
 *
 * @param row 成员行
 */
async function onToggle(row: TenantMemberRow) {
  acting.value = true;
  try {
    await toggleTenantMember(row.id, !row.enable);
    await load();
  } catch (ex) {
    MessagePlugin.error(tenantMemberError(ex));
  } finally {
    acting.value = false;
  }
}

/**
 * 移除成员（二次确认）。
 *
 * @param row 成员行
 */
async function onRemove(row: TenantMemberRow) {
  const confirmed = window.confirm($t('确认移除成员「{0}」？', row.userName || `#${row.userId}`));
  if (!confirmed) return;
  acting.value = true;
  try {
    await removeTenantMember(row.id);
    MessagePlugin.success($t('已移除'));
    await load();
  } catch (ex) {
    MessagePlugin.error(tenantMemberError(ex));
  } finally {
    acting.value = false;
  }
}

onMounted(load);

/**
 * 打开实体新增表单（查询参数预填租户）。
 *
 * 不重复实现“成员管理页”：这是租户关系实体的标准新增入口，租户编号经查询参数预填，
 * 与「我的租户 → 成员管理」页里的快捷加入互补，二者使用同一租户作用域。
 */
function openAddForm() {
  if (!tenantId.value) return;
  void router.push({ name: 'DynamicPage', params: { type: ['Admin', 'TenantUser'] }, query: { tenantId: String(tenantId.value) } });
}
</script>

<style scoped>
.tenant-members-page {
  padding: 0 16px 16px;
}
.members-card {
  max-width: 1100px;
  margin: 0 auto;
}
.page-alert {
  margin-bottom: 12px;
}
.add-card {
  margin-bottom: 12px;
}
.add-row {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
.user-select,
.role-select {
  width: 260px;
}
@media (max-width: 768px) {
  .add-row > * {
    width: 100%;
  }
  .user-select,
  .role-select {
    width: 100%;
  }
}
</style>
