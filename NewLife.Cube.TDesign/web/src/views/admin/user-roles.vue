<!--
  用户角色分配（H-03）：主角色 + 角色组。
  主角色决定默认权限与显示角色名，角色组叠加权限；数据范围由角色/部门配置决定。
-->
<template>
  <div class="user-role-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('用户角色分配') }}</h2>
        <p>{{ $t('主角色决定默认权限与显示角色名，角色组叠加权限；数据范围由角色与部门配置决定。') }}</p>
      </div>
      <t-space>
        <t-input v-model="keyword" :placeholder="$t('搜索用户名/昵称')" clearable class="search-input" @enter="loadUsers" />
        <t-button theme="primary" :loading="loading" @click="loadUsers">{{ $t('查询') }}</t-button>
      </t-space>
    </div>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert">
      <template #operation>
        <t-button size="small" variant="outline" @click="loadUsers">{{ $t('重试') }}</t-button>
      </template>
    </t-alert>
    <t-alert v-if="savedTip" theme="success" :message="savedTip" class="page-alert" />

    <t-card :bordered="true">
      <div class="cube-table-scroll">
        <t-table
          :data="users"
          :columns="columns"
          :loading="loading"
          row-key="id"
          :pagination="pagination"
          bordered
          @page-change="onPageChange"
        >
        <template #roleName="{ row }">
          <t-tag v-if="row.roleName" size="small" variant="light">{{ row.roleName }}</t-tag>
          <span v-else class="muted">{{ $t('未分配') }}</span>
        </template>
        <template #roleIds="{ row }">
          <span class="muted">{{ row.roleNames || row.roleIds || '-' }}</span>
        </template>
        <template #enable="{ row }">
          <t-tag size="small" :theme="row.enable === false ? 'default' : 'success'" variant="light">
            {{ row.enable === false ? '停用' : '启用' }}
          </t-tag>
        </template>
        <template #operations="{ row }">
          <t-link theme="primary" @click="openAssign(row)">{{ $t('分配角色') }}</t-link>
        </template>
        <template #empty>
          <t-empty :description="$t('没有匹配的用户')" />
        </template>
      </t-table>
      </div>
    </t-card>

    <t-dialog v-model:visible="assign.visible" :header="$t('分配角色')" width="520px" :footer="false" :close-on-overlay-click="false">
      <t-alert v-if="assign.error" theme="error" :message="assign.error" class="page-alert" />
      <t-descriptions :column="1" bordered size="small" class="assign-user">
        <t-descriptions-item :label="$t('用户')">{{ assign.userName }}</t-descriptions-item>
      </t-descriptions>
      <t-form label-align="top" class="assign-form">
        <t-form-item :label="$t('主角色')">
          <t-select v-model="assign.roleId" clearable filterable :placeholder="$t('选择主角色')">
            <t-option v-for="role in roles" :key="role.id" :value="role.id" :label="role.name" />
          </t-select>
        </t-form-item>
        <t-form-item :label="$t('角色组')">
          <t-select v-model="assign.roleIds" multiple filterable clearable :placeholder="$t('可叠加多个角色')">
            <t-option v-for="role in roles" :key="role.id" :value="role.id" :label="role.name" />
          </t-select>
        </t-form-item>
      </t-form>
      <t-alert theme="info" :message="$t('保存后需用户重新登录或等待权限缓存刷新才会生效。')" />
      <div class="dialog-actions">
        <t-button variant="outline" @click="assign.visible = false">{{ $t('取消') }}</t-button>
        <t-button theme="primary" :loading="assign.saving" @click="saveAssign">{{ $t('保存') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { api } from '@/api';

interface RoleRow {
  id: number;
  name: string;
}

interface UserRow {
  id: number;
  name?: string;
  displayName?: string;
  roleName?: string;
  roleNames?: string;
  roleIds?: string;
  enable?: boolean;
}

const users = ref<UserRow[]>([]);
const roles = ref<RoleRow[]>([]);
const keyword = ref('');
const loading = ref(false);
const error = ref('');
const savedTip = ref('');
const pagination = reactive({ current: 1, pageSize: 20, total: 0, showJumper: true, showPageSize: true });

const columns = [
  { colKey: 'id', title: '编号', width: 90, align: 'center' as const },
  { colKey: 'name', title: '用户名', width: 180 },
  { colKey: 'displayName', title: '昵称', width: 180 },
  { colKey: 'roleName', title: '主角色', width: 160 },
  { colKey: 'roleIds', title: '角色组', minWidth: 200 },
  { colKey: 'enable', title: '状态', width: 100, align: 'center' as const },
  { colKey: 'operations', title: '操作', width: 120, fixed: 'right' as const },
];

const assign = reactive({
  visible: false,
  userId: 0,
  userName: '',
  roleId: undefined as number | undefined,
  roleIds: [] as number[],
  saving: false,
  error: '',
});

async function loadRoles() {
  try {
    const res = await api.page.getList<RoleRow>('/Admin/Role', { pageIndex: 1, pageSize: 100 });
    roles.value = (res.data ?? []).filter((role) => role?.id);
  } catch {
    roles.value = [];
  }
}

async function loadUsers() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.page.getList<UserRow>('/Admin/User', {
      pageIndex: pagination.current,
      pageSize: pagination.pageSize,
      key: keyword.value.trim() || undefined,
    });
    users.value = res.data ?? [];
    pagination.total = Number((res as unknown as { page?: { totalCount?: number } }).page?.totalCount ?? pagination.total) || users.value.length;
  } catch (ex: unknown) {
    const status = (ex as { response?: { status?: number } })?.response?.status;
    error.value = status === 403 ? '没有查看用户的权限' : ex instanceof Error ? ex.message : '用户列表加载失败';
    users.value = [];
  } finally {
    loading.value = false;
  }
}

function onPageChange(pageInfo: { current: number; pageSize: number }) {
  pagination.current = pageInfo.current;
  pagination.pageSize = pageInfo.pageSize;
  void loadUsers();
}

function parseRoleIds(value: unknown): number[] {
  if (Array.isArray(value)) return value.map(Number).filter((id) => Number.isFinite(id) && id > 0);
  return String(value ?? '')
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((id) => Number.isFinite(id) && id > 0);
}

async function openAssign(row: UserRow) {
  assign.visible = true;
  assign.error = '';
  assign.userId = row.id;
  assign.userName = row.displayName ? `${row.displayName}（${row.name ?? row.id}）` : row.name || String(row.id);
  assign.roleId = undefined;
  assign.roleIds = [];
  try {
    const detail = await api.page.getDetail<Record<string, unknown>>('/Admin/User', row.id);
    const data = detail.data ?? {};
    const roleId = Number(data.roleId ?? data.RoleId ?? 0);
    assign.roleId = roleId > 0 ? roleId : undefined;
    assign.roleIds = parseRoleIds(data.roleIds ?? data.RoleIds);
  } catch {
    // 详情不可用时保留空选择，允许直接重新分配
  }
}

async function saveAssign() {
  if (!assign.userId) return;
  assign.saving = true;
  assign.error = '';
  try {
    const roleIds = assign.roleIds.join(',');
    const res = await api.page.update(
      '/Admin/User',
      { roleId: assign.roleId ?? 0, roleIds },
      assign.userId,
    );
    if (res.code !== 0) {
      assign.error = res.message || '保存失败';
      return;
    }
    assign.visible = false;
    savedTip.value = `已更新用户 ${assign.userName} 的角色`;
    MessagePlugin.success($t('角色已保存'));
    await loadUsers();
  } catch (ex) {
    assign.error = ex instanceof Error ? ex.message : '保存失败';
    MessagePlugin.error(assign.error);
  } finally {
    assign.saving = false;
  }
}

onMounted(async () => {
  await loadRoles();
  await loadUsers();
});
</script>

<style scoped>
.user-role-page {
  max-width: var(--cube-content-max);
  margin: 0 auto;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.page-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.page-head p {
  margin: 0;
  max-width: 760px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.search-input {
  width: 220px;
}
.page-alert {
  margin-bottom: 12px;
}
.muted {
  color: var(--td-text-color-placeholder);
}
.assign-user {
  margin-bottom: 12px;
}
.assign-form {
  margin-bottom: 8px;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
