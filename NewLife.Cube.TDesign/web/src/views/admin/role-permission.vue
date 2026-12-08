<!--
  角色权限树（H-02）：菜单树 × 权限位矩阵，支持父级半选、整列全选与保存权限掩码。
  数据来自 /api/Admin/Role/PermissionTree，保存走 /api/Admin/Role/SavePermission。
-->
<template>
  <div class="perm-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('角色权限树') }}</h2>
        <p>{{ $t('勾选菜单可执行的操作位；父级半选表示部分子菜单已授权。保存格式为「资源#权限位」。') }}</p>
      </div>
      <t-space>
        <t-select v-model="roleId" :loading="loadingRoles" class="role-select" :placeholder="$t('选择角色')" @change="loadTree">
          <t-option v-for="role in roles" :key="role.id" :value="role.id" :label="role.name" />
        </t-select>
        <t-button variant="outline" :loading="loading" @click="loadTree">{{ $t('刷新') }}</t-button>
        <t-button theme="primary" :loading="saving" :disabled="!roleId || !rows.length" @click="save">{{ $t('保存') }}</t-button>
      </t-space>
    </div>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert">
      <template #operation>
        <t-button size="small" variant="outline" @click="loadTree">{{ $t('重试') }}</t-button>
      </template>
    </t-alert>
    <t-alert v-if="restrictedTip" theme="warning" :message="restrictedTip" class="page-alert" data-testid="permission-restricted" />
    <t-alert v-if="savedTip" theme="success" :message="savedTip" class="page-alert" />

    <t-card :bordered="true">
      <!-- 整菜单快捷操作（SPA-49r）：全部 / 只读 / 清空，不必逐个勾选 -->
      <div v-if="rows.length" class="perm-toolbar" data-testid="permission-toolbar">
        <t-space wrap>
          <t-button size="small" variant="outline" data-testid="permission-all" @click="bulk('all')">{{ $t('全部权限') }}</t-button>
          <t-button size="small" variant="outline" data-testid="permission-read" @click="bulk('read')">{{ $t('只读权限') }}</t-button>
          <t-button size="small" variant="outline" theme="danger" data-testid="permission-none" @click="bulk('none')">
            {{ $t('清空权限') }}
          </t-button>
          <span class="perm-count">{{ $t('已勾选 {0} 项', grantedCount) }}</span>
          <span v-if="restricted" class="perm-hint">{{ $t('受限模式：只能改动自己拥有的权限位') }}</span>
        </t-space>
      </div>
      <t-loading :loading="loading" size="small" style="width: 100%">
        <div v-if="!rows.length && !loading" class="empty-wrap">
          <t-empty :description="$t('请选择角色后加载权限树')" />
        </div>
        <div v-else class="perm-scroll">
          <table class="perm-table">
            <thead>
              <tr>
                <th class="col-name">{{ $t('菜单') }}</th>
                <th class="col-all">{{ $t('全选') }}</th>
                <th v-for="flag in flagDefs" :key="flag.value" class="col-flag">
                  <div class="flag-head">
                    <t-checkbox
                      :checked="columnChecked(flag.value)"
                      :indeterminate="columnIndeterminate(flag.value)"
                      @change="(v: any) => toggleColumn(flag.value, !!v)"
                    />
                    <span>{{ flag.name }}</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.id" :class="{ 'is-group': row.depth === 0 }">
                <td class="col-name">
                  <span class="node-name" :style="{ paddingLeft: `${row.depth * 18}px` }">
                    <span v-if="row.depth" class="tree-mark">└</span>
                    {{ row.displayName || row.name }}
                  </span>
                </td>
                <td class="col-all">
                  <t-checkbox
                    :checked="rowChecked(row.id)"
                    :indeterminate="rowIndeterminate(row.id)"
                    @change="(v: any) => toggleRow(row, !!v)"
                  />
                </td>
                <td v-for="flag in flagDefs" :key="flag.value" class="col-flag">
                  <t-checkbox
                    v-if="hasFlag(row, flag.value)"
                    :checked="!!state[row.id]?.[flag.value]"
                    :indeterminate="isPermissionIndeterminate(state, tree, row.id, flag.value)"
                    @change="(v: any) => setFlag(row.id, flag.value, !!v)"
                  />
                  <span v-else class="flag-empty">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </t-loading>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { api } from '@/api';
import {
  applyPermissionBulk,
  buildPermissionState,
  buildPermissionString,
  collectFlagDefs,
  collectOwnedMasks,
  countGranted,
  flattenPermissionTree,
  isPermissionIndeterminate,
  normalizePermissionTree,
  toggleFlagColumn,
  togglePermission,
  type FlatPermissionNode,
  type PermissionBulkAction,
  type PermissionFlag,
  type PermissionNode,
  type PermissionState,
} from '@/utils/permission';

interface RoleRow {
  id: number;
  name: string;
}

const roles = ref<RoleRow[]>([]);
const roleId = ref<number>();
const tree = ref<PermissionNode[]>([]);
const rows = ref<FlatPermissionNode[]>([]);
const flagDefs = ref<PermissionFlag[]>([]);
const state = ref<PermissionState>({});
const loadingRoles = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const savedTip = ref('');
const restrictedTip = ref('');
/** 受限模式（租户管理员）：后端只返回自己拥有的权限位，前端按 owned 掩码限制批量操作 */
const restricted = ref(false);
/** 当前用户拥有的权限位掩码（受限模式用于批量操作求交；非受限模式为空） */
const owned = ref<Record<number, number> | null>(null);
/** 已勾选的权限位数量 */
const grantedCount = computed(() => countGranted(state.value));

async function loadRoles() {
  loadingRoles.value = true;
  try {
    const res = await api.page.getList<RoleRow>('/Admin/Role', { pageIndex: 1, pageSize: 100 });
    roles.value = (res.data ?? []).filter((role) => role && role.id);
    if (!roleId.value && roles.value.length) roleId.value = roles.value[0].id;
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '角色列表加载失败';
  } finally {
    loadingRoles.value = false;
  }
}

async function loadTree() {
  if (!roleId.value) return;
  loading.value = true;
  error.value = '';
  savedTip.value = '';
  restrictedTip.value = '';
  try {
    const response = await api.client.request({
      url: '/Admin/Role/PermissionTree',
      method: 'GET',
      params: { roleId: roleId.value },
    });
    const body = (response as unknown as { data?: { code?: number; message?: string; data?: unknown } }).data;
    if (body?.code && body.code !== 0) {
      error.value = body.message || '权限树加载失败';
      return;
    }
    const payload = normalizePermissionTree(body?.data);
    tree.value = payload.tree;
    restricted.value = payload.restricted;
    owned.value = collectOwnedMasks(tree.value);
    rows.value = flattenPermissionTree(tree.value);
    flagDefs.value = collectFlagDefs(tree.value);
    state.value = buildPermissionState(tree.value);
    // 受限模式（租户管理员）只能改动自己拥有的权限位，界面明确说明
    restrictedTip.value = payload.restricted ? $t('受限模式：只能改动自己拥有的权限位，其余权限保持不变') : '';
    if (!tree.value.length) error.value = '该角色没有可配置的菜单，或后端未返回权限树';
  } catch (ex: unknown) {
    const status = (ex as { response?: { status?: number } })?.response?.status;
    error.value = status === 403 ? '没有查看角色权限的权限' : ex instanceof Error ? ex.message : '权限树加载失败';
  } finally {
    loading.value = false;
  }
}

function hasFlag(row: FlatPermissionNode, value: number): boolean {
  return (row.flags ?? []).some((flag) => flag.value === value);
}

function rowChecked(id: number): boolean {
  const row = rows.value.find((item) => item.id === id);
  if (!row) return false;
  const flags = row.flags ?? [];
  return flags.length > 0 && flags.every((flag) => !!state.value[id]?.[flag.value]);
}

function rowIndeterminate(id: number): boolean {
  const row = rows.value.find((item) => item.id === id);
  if (!row) return false;
  const flags = row.flags ?? [];
  const some = flags.some((flag) => !!state.value[id]?.[flag.value]);
  return some && !rowChecked(id);
}

function toggleRow(row: FlatPermissionNode, value: boolean) {
  let next = state.value;
  for (const flag of row.flags ?? []) next = togglePermission(next, tree.value, row.id, flag.value, value);
  state.value = next;
}

function columnChecked(value: number): boolean {
  const nodes = rows.value.filter((row) => hasFlag(row, value));
  return nodes.length > 0 && nodes.every((row) => !!state.value[row.id]?.[value]);
}

function columnIndeterminate(value: number): boolean {
  const nodes = rows.value.filter((row) => hasFlag(row, value));
  const some = nodes.some((row) => !!state.value[row.id]?.[value]);
  return some && !columnChecked(value);
}

function toggleColumn(value: number, checked: boolean) {
  state.value = toggleFlagColumn(state.value, tree.value, value, checked);
}

function setFlag(id: number, value: number, checked: boolean) {
  state.value = togglePermission(state.value, tree.value, id, value, checked);
}

/**
 * 整菜单快捷操作：全部权限 / 只读权限 / 清空权限。
 *
 * @param action 批量操作类型
 */
function bulk(action: PermissionBulkAction) {
  if (loading.value || !rows.value.length) return;
  // 批量操作是否需要 owned 约束：受限模式下按「当前 mask ∩ owned」合并
  state.value = applyPermissionBulk(state.value, tree.value, action, restricted.value ? owned.value : undefined);
}

async function save() {
  if (!roleId.value) return;
  saving.value = true;
  error.value = '';
  savedTip.value = '';
  try {
    const permission = buildPermissionString(state.value);
    const response = await api.client.request({
      url: '/Admin/Role/SavePermission',
      method: 'POST',
      data: { roleId: roleId.value, permission },
    });
    const body = (response as unknown as { data?: { code?: number; message?: string } }).data;
    if (body?.code && body.code !== 0) {
      error.value = body.message || '保存失败';
      return;
    }
    savedTip.value = `已保存 ${roleId.value} 号角色的权限`;
    MessagePlugin.success($t('权限已保存'));
    await loadTree();
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '保存失败';
    MessagePlugin.error(error.value);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  await loadRoles();
  if (roleId.value) await loadTree();
});
</script>

<style scoped>
.perm-page {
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
.role-select {
  width: 220px;
}
.page-alert {
  margin-bottom: 12px;
}
.empty-wrap {
  padding: 32px 0;
}
.perm-count {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
.perm-hint {
  color: var(--td-warning-color);
  font-size: 12px;
}
.perm-scroll {
  max-height: 70vh;
  overflow: auto;
}
.perm-toolbar {
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--td-component-stroke);
}
.perm-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.perm-table th,
.perm-table td {
  padding: 8px 12px;
  border-bottom: 1px solid var(--td-component-stroke);
  text-align: left;
  white-space: nowrap;
}
.perm-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--td-bg-color-secondarycontainer);
  font-weight: 600;
}
.col-name {
  min-width: 260px;
}
.col-all {
  width: 80px;
  text-align: center !important;
}
.col-flag {
  width: 110px;
  text-align: center !important;
}
.flag-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.node-name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tree-mark {
  color: var(--td-text-color-placeholder);
}
.is-group {
  background: var(--td-bg-color-container-hover);
  font-weight: 600;
}
.flag-empty {
  color: var(--td-text-color-placeholder);
}
</style>
