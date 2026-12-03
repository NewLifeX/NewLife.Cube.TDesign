<template>
  <div class="dynamic-page">
    <t-loading v-if="initializing" class="page-loading" size="small" text="页面加载中..." />

    <!-- 元数据不可用：友好降级，避免白屏 -->
    <t-result v-else-if="metaError" theme="warning" title="页面暂不支持" :description="metaError" />

    <template v-else>
      <!-- 配置页：ConfigController，无列表，仅字段表单 -->
      <t-card v-if="configMode" :title="configTitle" class="config-card">
        <t-alert v-if="configError" theme="error" :message="configError" class="page-alert" />
        <t-loading :loading="configLoading" size="small" style="width: 100%">
          <t-form :data="configData" label-align="top">
            <div class="form-grid">
              <t-form-item
                v-for="field in configFields"
                :key="field.name"
                :label="field.displayName || field.name"
                :class="{ wide: isWideField(field) }"
              >
                <FieldInput :field="field" v-model="configData[formKeyOf(field, configData)]" :disabled="!canEdit" :upload-type="typePath" />
              </t-form-item>
            </div>
          </t-form>
          <t-space v-if="canEdit">
            <t-button theme="primary" :loading="configSaving" @click="saveConfig">保存</t-button>
            <t-button variant="outline" :loading="configLoading" @click="loadConfigData">重置</t-button>
          </t-space>
          <t-alert v-else theme="info" message="当前账号没有修改权限" />
        </t-loading>
      </t-card>

      <template v-else>
        <!-- 搜索区 -->
        <SearchBar
          v-if="showSearch && searchFields.length"
          v-model="searchForm"
          :fields="searchFields"
          :loading="loading"
          @search="handleSearch"
          @reset="handleReset"
        />

        <t-alert v-if="dataError" theme="error" :message="dataError" class="page-alert" />

        <!-- 图表视图 -->
        <t-card v-if="viewMode === 'chart'" class="chart-card">
          <div v-if="chartList.length">
            <div
              v-for="(_, idx) in chartList"
              :key="idx"
              :ref="(el: any) => setChartRef(el as HTMLElement, idx)"
              class="chart-item"
            />
          </div>
          <t-empty v-else description="暂无图表" />
        </t-card>

        <!-- 工具栏 -->
        <div class="toolbar">
          <t-space wrap>
            <t-button v-if="showAdd" theme="primary" @click="openAdd">
              <template #icon><add-icon /></template>
              新增
            </t-button>
            <t-button v-if="showDelete && selectable" theme="danger" :disabled="!selectedKeys.length" @click="handleBatchDelete">
              <template #icon><delete-icon /></template>
              批量删除
            </t-button>
            <t-button variant="outline" @click="refresh">
              <template #icon><refresh-icon /></template>
              刷新
            </t-button>
            <t-button variant="outline" @click="toggleView">
              {{ viewMode === 'table' ? '图表' : '表格' }}
            </t-button>
            <ColumnSetting v-if="allListFields.length" v-model="columnPrefs" :fields="allListFields" @change="onColumnPrefsChange" />
            <t-dropdown v-if="state.canDevelop" :options="developOptions" trigger="click" @click="handleDevelop">
              <t-button theme="warning" variant="outline">
                <template #icon><chart-icon /></template>
                高级
              </t-button>
            </t-dropdown>
          </t-space>

          <t-space wrap>
            <t-button
              v-for="item in customToolbar"
              :key="item.name"
              :theme="toolbarButtonTheme(item)"
              variant="outline"
              :disabled="item.requiresSelection && !selectedKeys.length"
              @click="runToolbarItem(item)"
            >
              {{ item.displayName || item.name }}
            </t-button>
            <t-dropdown v-if="showExport" :options="exportOptions" trigger="click" @click="(v: any) => handleExport(String(v.value ?? ''))">
              <t-button variant="outline">
                <template #icon><upload-icon /></template>
                导出
              </t-button>
            </t-dropdown>
            <t-button v-if="showImport" variant="outline" @click="chooseImport">
              <template #icon><download-icon /></template>
              导入
            </t-button>
            <input ref="importInput" type="file" class="hidden-input" @change="onImportFile" />
            <input ref="actionInput" type="file" class="hidden-input" @change="onActionFile" />
          </t-space>
        </div>

        <!-- 数据表格 -->
        <t-table
          v-show="viewMode === 'table'"
          :data="tableData"
          :columns="columns"
          :loading="loading"
          :row-key="rowKeyName"
          :pagination="pagination"
          :selected-row-keys="selectedKeys"
          :tree="treeField ? { childrenKey: 'children', treeNodeColumnIndex: 0 } : undefined"
          :expanded-tree-nodes="expandedTreeNodes"
          bordered
          stripe
          @page-change="onPageChange"
          @select-change="onSelect"
          @sort-change="onSortChange"
          @row-dblclick="onRowDblclick"
          @expanded-tree-nodes-change="(keys: any[]) => (expandedTreeNodes = keys)"
        ></t-table>

        <!-- 统计行 -->
        <div v-if="showFooter && statData" class="stat-row">
          <t-space wrap>
            <span class="stat-title">合计</span>
            <span v-for="field in displayFields" :key="field.name" class="stat-item">
              <template v-if="statValue(field) !== ''">{{ field.displayName || field.name }}：{{ statValue(field) }}</template>
            </span>
          </t-space>
        </div>
      </template>
    </template>

    <!-- 新增 / 编辑弹窗 -->
    <t-dialog
      v-if="formVisible"
      v-model:visible="formVisible"
      :header="isEdit ? '编辑' : '新增'"
      width="760px"
      :footer="false"
      :close-on-overlay-click="false"
    >
      <t-alert v-if="formError" theme="error" :message="formError" class="page-alert" />
      <t-form :data="formData" label-align="top">
        <template v-for="group in formGroups" :key="group.category">
          <t-divider v-if="formGroups.length > 1" align="left">{{ group.category }}</t-divider>
          <div class="form-grid">
            <t-form-item
              v-for="field in group.fields"
              :key="field.name"
              :label="field.displayName || field.name"
              :required-mark="isRequired(field)"
              :class="{ wide: isWideField(field), 'has-error': !!formErrors[field.name] }"
            >
              <FieldInput
                :field="field"
                v-model="formData[formKeyOf(field, formData)]"
                :upload-type="typePath"
                :record-id="isEdit ? formRecordId : undefined"
                :parent-value="parentValueOf(field)"
              />
              <div v-if="isHintField(field)" class="field-description">{{ field.description }}</div>
              <div v-if="formErrors[field.name]" class="field-error">{{ formErrors[field.name] }}</div>
            </t-form-item>
          </div>
        </template>
      </t-form>
      <div class="dialog-actions">
        <t-button variant="outline" @click="formVisible = false">取消</t-button>
        <t-button theme="primary" :loading="formLoading" @click="submitForm">保存</t-button>
      </div>
    </t-dialog>

    <!-- 详情弹窗 -->
    <t-dialog v-if="detailVisible" v-model:visible="detailVisible" header="详情" width="720px" :footer="false">
      <t-descriptions :column="1" bordered>
        <t-descriptions-item v-for="field in detailFields" :key="field.name" :label="field.displayName || field.name">
          <a v-if="detailLink(field)" :href="detailLink(field)!.href" :target="detailLink(field)!.target" rel="noopener noreferrer">
            {{ detailLink(field)!.text }}
          </a>
          <span v-else class="detail-value">{{ formatFieldValue(field, rawFieldValue(detailData, field)) || '-' }}</span>
        </t-descriptions-item>
      </t-descriptions>
    </t-dialog>
  </div>
</template><script setup lang="ts">
import { computed, h, markRaw, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { AddIcon, ChartIcon, DeleteIcon, DownloadIcon, RefreshIcon, UploadIcon } from 'tdesign-icons-vue-next';
import {
  ApiError,
  EXPORT_FORMATS,
  normalizeChartList,
  PageLogic,
  resolveColumnAlign,
  resolveColumnWidth,
  resolveModelKey,
  shouldDisposeCharts,
  toggleListView,
  type DataField,
  type PageState,
  type ToolbarItem,
} from '@newlifex/cube';
import * as echarts from 'echarts';
import { api } from '@/api';
import { useUserStore } from '@/stores/user';
import ColumnSetting from '@/components/ColumnSetting.vue';
import FieldInput from '@/components/FieldInput.vue';
import SearchBar from '@/components/SearchBar.vue';
import { registerAiFillTarget } from '@/utils/aiFormBridge';
import { resetAiPageContext, setAiPageContext } from '@/utils/aiContext';
import {
  formatFieldValue,
  isColorField,
  isFileField,
  isIconField,
  isImageField,
  rawFieldValue,
  resolveFieldLink,
} from '@/utils/format';
import {
  buildSubmitData,
  formatFieldErrors,
  isFieldRequired,
  isFieldVisible,
  normalizeFieldValue,
  validateFields,
} from '@/utils/form';
import { resolveIconComponent } from '@/utils/icons';
import { findModelKey, readRowId, resolveRowKeyName } from '@/utils/modelField';
import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '@/utils/prefs';
import { buildSearchParams } from '@/utils/search';
import { buildTreeRows, collectTreeKeys, detectTreeField } from '@/utils/tree';

const route = useRoute();
const userStore = useUserStore();
const typePath = computed(() => '/' + ((route.params.type as string[]) || []).join('/'));

// ── 页面状态（PageLogic 驱动） ──
const state = reactive<PageState>({
  listFields: [],
  searchFields: [],
  addFields: [],
  editFields: [],
  detailFields: [],
  pkField: 'id',
  tableData: [],
  statData: null,
  pagination: { pageIndex: 1, pageSize: 20, totalCount: 0 },
  chartList: [],
  loading: false,
  formLoading: false,
  pageSetting: null,
  entity: null,
  toolbar: [],
  ui: {},
  preset: null,
  canAdd: true,
  canEdit: true,
  canDelete: true,
  canExport: true,
  canImport: true,
  canDevelop: false,
});

const logic = new PageLogic({
  api,
  update: (partial) => Object.assign(state, partial),
  menuPermissions: () => userStore.getMenuPermission(typePath.value),
  userPermission: () => userStore.userInfo?.permission,
  isSystemAdmin: () => !!(userStore.userInfo as { isSystemAdmin?: boolean } | null)?.isSystemAdmin,
});

// ── 元数据 ──
const initializing = ref(true);
const metaError = ref('');
const allListFields = ref<DataField[]>([]);
const columnPrefs = ref<ColumnPrefs>({ hidden: [], order: [] });
const treeField = ref<string | undefined>();
const expandedTreeNodes = ref<(string | number)[]>([]);
const statData = ref<Record<string, unknown> | null>(null);

// ── 配置页 ──
const configMode = ref(false);
const configFields = ref<DataField[]>([]);
const configTitle = ref('');
const configData = reactive<Record<string, unknown>>({});
const configLoading = ref(false);
const configSaving = ref(false);
const configError = ref('');

// ── 表格 ──
const tableData = ref<Record<string, unknown>[]>([]);
const loading = ref(false);
const dataError = ref('');
const selectedKeys = ref<(string | number)[]>([]);
const pagination = reactive({
  current: 1,
  pageSize: 20,
  total: 0,
  showJumper: true,
  showPageSize: true,
  pageSizeOptions: [10, 20, 50, 100],
});
const viewMode = ref<'table' | 'chart'>('table');

// ── 搜索 ──
const searchForm = reactive<Record<string, unknown>>({});
const searchFields = computed(() => state.searchFields.map((item) => item.field));
const showSearch = computed(() => state.pageSetting?.enableNavbar !== false);

// ── 表单 ──
const formVisible = ref(false);
const isEdit = ref(false);
const formLoading = ref(false);
const formError = ref('');
const formData = reactive<Record<string, unknown>>({});
const formErrors = reactive<Record<string, string>>({});
const formRecordId = ref<string | number | undefined>();

const formFields = computed(() => {
  const mappings = isEdit.value ? state.editFields : state.addFields;
  const fields = mappings.map((item) => item.field);
  return fields.length ? fields : [...state.addFields, ...state.editFields].map((item) => item.field);
});

const groups = computed(() => {
  const map = new Map<string, DataField[]>();
  for (const field of formFields.value) {
    if (!isFieldVisible(field, formData)) continue;
    const category = field.category || '基本信息';
    if (!map.has(category)) map.set(category, []);
    map.get(category)!.push(field);
  }
  return Array.from(map.entries()).map(([category, fields]) => ({ category, fields }));
});

const formGroups = computed(() => groups.value);

// ── 详情 ──
const detailVisible = ref(false);
const detailData = reactive<Record<string, unknown>>({});
const detailFields = computed(() => {
  const fields = state.detailFields.map((item) => item.field);
  return fields.length ? fields : allListFields.value;
});

// ── 图表 ──
const chartList = ref<unknown[]>([]);
const chartInstances = ref<any[]>([]);
let chartTimer: ReturnType<typeof setTimeout> | null = null;

// ── 权限 / 工具栏可见性 ──
const isReadOnly = computed(() => state.pageSetting?.isReadOnly === true);
const canAdd = computed(() => state.canAdd && !isReadOnly.value);
const canEdit = computed(() => state.canEdit && !isReadOnly.value);
const showAdd = computed(() => canAdd.value && state.pageSetting?.enableAdd !== false);
const showEdit = computed(() => canEdit.value);
const showDelete = computed(() => state.canDelete && !isReadOnly.value);
const showExport = computed(() => state.canExport && state.pageSetting?.enableToolbar !== false);
const showImport = computed(() => state.canImport && state.pageSetting?.enableToolbar !== false);
const showFooter = computed(() => state.pageSetting?.enableFooter !== false);
const selectable = computed(() => state.pageSetting?.enableSelect !== false);
const customToolbar = computed(() => (state.toolbar ?? []).filter((item) => item.kind !== 'custom'));
const exportFormats = EXPORT_FORMATS;
const exportOptions = EXPORT_FORMATS.map((item) => ({ content: item.label, value: item.key }));
const developOptions = [
  { content: '备份数据', value: 'Backup' },
  { content: '备份并导出', value: 'BackupAndExport' },
  { content: '还原备份', value: 'Restore' },
  { content: '清空数据表', value: 'Clear' },
];

/** 字段在模型里的读写键：映射字段落到关联键，并兼容 camelCase/PascalCase */
function formKeyOf(field: DataField, model: Record<string, unknown>): string {
  return resolveModelKey(field, model);
}

/** 宽字段（长文本、富文本、JSON 等）占满整行 */
function isWideField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  const widget = field.typeName ?? '';
  return (
    ['textarea', 'html', 'markdown', 'json', 'richtext', 'code'].includes(itemType) ||
    (widget === 'String' && (field.length ?? 0) >= 300)
  );
}

function isRequired(field: DataField): boolean {
  return isFieldRequired(field, formData);
}

/** 字段提示只在它比标签多出信息时才显示，避免“名称/编号”这类同义提示重复占位 */
function isHintField(field: DataField): boolean {
  const hint = (field.description ?? '').trim();
  if (!hint) return false;
  const label = (field.displayName || field.name || '').trim();
  return hint !== label;
}

function parentValueOf(field: DataField): unknown {
  if (!field.parentField) return undefined;
  const key = resolveModelKey({ name: field.parentField }, formData);
  return formData[key] ?? formData[field.parentField];
}

function installColumnPrefs() {
  columnPrefs.value = loadColumnPrefs(typePath.value);
  allListFields.value = state.listFields.map((item) => item.field);
  treeField.value = (state.pageSetting as { tree?: boolean } | null)?.tree
    ? detectTreeField(allListFields.value, state.pkField)
    : undefined;
}

const displayFields = computed(() =>
  applyColumnPrefs(allListFields.value, columnPrefs.value).filter((field) => field.visible !== false),
);

function onColumnPrefsChange(prefs: ColumnPrefs) {
  columnPrefs.value = prefs;
  saveColumnPrefs(typePath.value, prefs);
}// ── 表格列 ──
/** 行主键列名：按数据实际返回的 Id 键名定位，未命中回退 id */
const rowKeyName = computed(() => resolveRowKeyName(tableData.value));

const columns = computed(() => {
  const list: any[] = displayFields.value.map((field) => ({
    colKey: field.name,
    title: field.header || field.displayName || field.name,
    width: resolveColumnWidth(field),
    align: resolveColumnAlign(field),
    ellipsis: true,
    sortable: true,
    fixed: field.fixed,
    cell: (_h: any, { row }: any) => cellRender(field, row),
  }));
  list.push({
    colKey: 'operations',
    title: '操作',
    width: 180,
    align: 'left',
    fixed: 'right',
    cell: (_h: any, { row }: any) => operationCell(row),
  });
  return list;
});

/** 操作列：详情 / 编辑 / 删除（软删除行显示恢复） */
function operationCell(row: Record<string, unknown>) {
  const buttons: any[] = [h('a', { class: 'op-link', onClick: () => void openDetail(row) }, '详情')];
  if (showEdit.value) {
    buttons.push(h('a', { class: 'op-link', onClick: () => void openEdit(row) }, '编辑'));
  }
  if (showDelete.value && !isDeletedRow(row)) {
    buttons.push(h('a', { class: 'op-link op-danger', onClick: () => void handleDelete(row) }, '删除'));
  }
  if (isDeletedRow(row)) {
    buttons.push(h('a', { class: 'op-link', onClick: () => void handleRestore(row) }, '恢复'));
  }
  return h('div', { class: 'op-links' }, buttons);
}

// ── 单元格渲染 ──
function cellRender(field: DataField, record: Record<string, unknown>) {
  const value = rawFieldValue(record, field);
  const link = resolveFieldLink(field, record);
  if (link) {
    if (field.dataAction) {
      return h(
        'a',
        {
          class: 'cell-link',
          href: link.href,
          onClick: (event: Event) => {
            event.preventDefault();
            void runDataAction(field, record);
          },
        },
        link.text || link.href,
      );
    }
    return h(
      'a',
      { class: 'cell-link', href: link.href, target: link.target, rel: link.target === '_blank' ? 'noopener noreferrer' : undefined },
      link.text || link.href,
    );
  }

  if (isImageField(field) && value) {
    return h('img', { class: 'cell-image', src: String(value), alt: '' });
  }
  if (isFileField(field) && value) {
    return h('a', { class: 'cell-link', href: String(value), target: '_blank', rel: 'noopener noreferrer' }, '下载');
  }
  if (isColorField(field) && value) {
    return h('span', { class: 'cell-color-wrap' }, [
      h('span', { class: 'cell-color', style: { background: String(value) } }),
      h('span', String(value)),
    ]);
  }
  if (isIconField(field) && value) {
    const icon = resolveIconComponent(String(value));
    return h('span', { class: 'cell-icon' }, [icon ? h(icon) : null, h('span', String(value))]);
  }
  const text = formatFieldValue(field, value);
  if (field.dataSource && Object.keys(field.dataSource).length > 0 && text) {
    return h('span', { class: 'cell-dict' }, text);
  }
  return h('span', text);
}

// ── 数据加载 ──
async function loadMeta() {
  initializing.value = true;
  metaError.value = '';
  configMode.value = false;
  try {
    const page = await api.page.getPage(typePath.value);
    const meta = (page.data ?? {}) as Record<string, any>;
    const rawAdd = meta.addForm ?? meta.fields?.form?.addForm;
    const rawEdit = meta.editForm ?? meta.fields?.form?.editForm;
    const isConfig = !Array.isArray(meta.list) && !!(rawEdit?.length || rawAdd?.length);

    if (isConfig) {
      configMode.value = true;
      configFields.value = rawEdit?.length ? rawEdit : rawAdd ?? [];
      configTitle.value = meta.entity?.displayName || meta.entity?.name || '系统配置';
      // 配置页没有 pageSetting，用菜单权限位判断是否可编辑（无任何权限配置时默认允许）
      const perms = userStore.getMenuPermission(typePath.value);
      const isSystem = !!(userStore.userInfo as { isSystemAdmin?: boolean } | null)?.isSystemAdmin;
      state.canEdit = isSystem || Object.keys(perms).length === 0 || '4' in perms;
      setAiPageContext({ page: 'form', mode: 'edit', id: 0, query: {} });
      await loadConfigData();
      return;
    }
    if (!Array.isArray(meta.list)) {
      metaError.value = '页面元数据不完整，当前皮肤暂不支持该页面';
      return;
    }

    // 权限位依赖用户信息（isSystemAdmin / permission），先确保已加载，避免首次进入页面时按钮被误隐藏
    if (!userStore.userInfo) {
      try {
        await userStore.fetchUserInfo();
      } catch {
        /* 未登录时由路由守卫处理 */
      }
    }

    await logic.loadFields(typePath.value);
    installColumnPrefs();
    await loadChartData();
    await loadData();
  } catch (ex) {
    metaError.value = ex instanceof Error ? `页面元数据加载失败：${ex.message}` : '页面元数据加载失败，当前皮肤可能暂不支持该页面';
  } finally {
    initializing.value = false;
  }
}

async function loadData() {
  loading.value = true;
  dataError.value = '';
  selectedKeys.value = [];
  try {
    logic.setPagination(pagination.current, pagination.pageSize);
    await logic.loadData(typePath.value, buildSearchParams(searchFields.value, searchForm));
    tableData.value = treeField.value
      ? buildTreeRows(state.tableData, state.pkField, treeField.value)
      : [...state.tableData];
    statData.value = (state.statData as Record<string, unknown> | null) ?? null;
    pagination.total = state.pagination.totalCount;
    expandedTreeNodes.value = treeField.value ? collectTreeKeys(tableData.value, state.pkField) : [];
  } catch (ex: any) {
    tableData.value = [];
    statData.value = null;
    const status = ex?.response?.status;
    dataError.value = status === 403 ? '没有查看权限' : ex?.message || '数据加载失败';
  } finally {
    loading.value = false;
    // 查询条件随数据刷新同步给 AI 助手，发送对话时编码为后端 _query
    setAiPageContext({ query: currentQuery() });
  }
}

async function loadChartData() {
  try {
    chartList.value = normalizeChartList(await logic.loadChart(typePath.value));
  } catch {
    chartList.value = [];
  }
}

// ── 配置页 ──
async function loadConfigData() {
  configLoading.value = true;
  configError.value = '';
  try {
    const res = await api.page.getList(typePath.value, {});
    const data = (res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : {}) as Record<string, unknown>;
    Object.keys(configData).forEach((key) => delete configData[key]);
    for (const field of configFields.value) {
      const sourceKey = resolveModelKey(field, data);
      if (sourceKey in data) configData[formKeyOf(field, configData)] = data[sourceKey];
    }
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : '配置加载失败';
  } finally {
    configLoading.value = false;
  }
}

async function saveConfig() {
  configSaving.value = true;
  configError.value = '';
  try {
    // 配置页保存同样按映射键提交
    const data: Record<string, unknown> = {};
    for (const field of configFields.value) {
      const key = formKeyOf(field, configData);
      if (key in configData) data[field.mapField || field.name] = normalizeFieldValue(field, configData[key]);
    }
    await api.client.put(typePath.value, data);
    MessagePlugin.success('保存成功');
    await loadConfigData();
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : '保存失败';
  } finally {
    configSaving.value = false;
  }
}

// ── 搜索 / 分页 / 排序 ──
function handleSearch() {
  pagination.current = 1;
  void loadData();
}

function handleReset() {
  Object.keys(searchForm).forEach((key) => delete searchForm[key]);
  pagination.current = 1;
  void loadData();
}

function onPageChange(pageInfo: { current: number; pageSize: number }) {
  pagination.current = pageInfo.current;
  pagination.pageSize = pageInfo.pageSize;
  void loadData();
}

function onSortChange(sort: { column?: { colKey?: string }; sort?: string }) {
  if (!sort?.column?.colKey || !sort.sort) return;
  // 服务端排序：sort 字段 + desc 标志
  (searchForm as Record<string, unknown>).sort = sort.column.colKey;
  (searchForm as Record<string, unknown>).desc = sort.sort === 'desc';
  pagination.current = 1;
  void loadData();
}

function refresh() {
  void loadData();
}

function toggleView() {
  viewMode.value = toggleListView(viewMode.value);
}

watch(viewMode, (mode) => {
  if (!shouldDisposeCharts(mode)) return;
  for (const instance of chartInstances.value) instance?.dispose();
  chartInstances.value = [];
});

function setChartRef(el: HTMLElement | null, idx: number) {
  if (!el) return;
  if (chartTimer) clearTimeout(chartTimer);
  chartTimer = setTimeout(() => {
    if (chartInstances.value[idx]) chartInstances.value[idx].dispose();
    const instance = markRaw(echarts.init(el));
    const option = chartList.value[idx] as { option?: unknown } | undefined;
    instance.setOption((option?.option ?? option ?? {}) as any);
    chartInstances.value[idx] = instance;
    chartTimer = null;
  }, 0);
}

function onChartResize() {
  for (const instance of chartInstances.value) instance?.resize();
}

// ── 选择 ──
function onSelect(keys: (string | number)[]) {
  selectedKeys.value = keys;
}// ── 新增 / 编辑 ──
function clearForm() {
  Object.keys(formData).forEach((key) => delete formData[key]);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  formError.value = '';
  formRecordId.value = undefined;
}

function toFormValue(field: DataField, value: unknown): unknown {
  if (value === null || value === undefined) return value;
  const type = (field.typeName ?? '').toLowerCase();
  if (type === 'datetime' || type === 'datetimeoffset') return formatDateTimeValue(value, true);
  if (type === 'date') return formatDateTimeValue(value, false);
  return value;
}

function formatDateTimeValue(value: unknown, withTime: boolean): string {
  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (!match) return text;
  const date = `${match[1]}-${match[2]}-${match[3]}`;
  return withTime ? `${date} ${match[4] ?? '00'}:${match[5] ?? '00'}:${match[6] ?? '00'}` : date;
}

function openAdd() {
  isEdit.value = false;
  clearForm();
  formVisible.value = true;
  setAiPageContext({ page: 'form', mode: 'add', id: 0, query: currentQuery() });
}

function openEdit(row: Record<string, unknown>) {
  isEdit.value = true;
  clearForm();
  const id = readRowId(row);
  formRecordId.value = id;
  for (const field of formFields.value) {
    const sourceKey = resolveModelKey(field, row);
    const value = field.mapField ? row[sourceKey] ?? row[field.name] : row[sourceKey];
    if (value !== undefined) formData[formKeyOf(field, formData)] = toFormValue(field, value);
  }
  if (id != null) {
    const pkKey = resolveModelKey({ name: state.pkField }, formData);
    formData[pkKey] = id;
  }
  formVisible.value = true;
  setAiPageContext({ page: 'form', mode: 'edit', id: id ?? 0, query: currentQuery() });
}

/** AI 填表：把 fill_form 生成的字段值写入当前表单；列表页收到时自动打开新增弹窗 */
function applyAiValues(values: Record<string, unknown>): boolean {
  if (configMode.value) {
    for (const [name, value] of Object.entries(values)) {
      const field = configFields.value.find((item) => item.name.toLowerCase() === name.toLowerCase());
      if (field) configData[formKeyOf(field, configData)] = value;
    }
    return true;
  }

  // 列表页直接触发填表时，先打开新增弹窗再回填
  if (!formVisible.value) {
    if (!showAdd.value) return false;
    openAdd();
  }

  for (const [name, value] of Object.entries(values)) {
    const field = formFields.value.find(
      (item) => item.name.toLowerCase() === name.toLowerCase() || (item.mapField || '').toLowerCase() === name.toLowerCase(),
    );
    if (field) formData[formKeyOf(field, formData)] = toFormValue(field, value);
    else formData[name] = value;
  }
  return true;
}

async function submitForm(): Promise<boolean> {
  formError.value = '';
  const errors = validateFields(formFields.value, formData);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  if (errors.length) {
    for (const item of errors) formErrors[item.field] = item.message;
    formError.value = formatFieldErrors(errors);
    MessagePlugin.warning(formError.value);
    return false;
  }

  formLoading.value = true;
  try {
    const data = buildSubmitData(formFields.value, formData, state.pkField, isEdit.value);
    if (isEdit.value) await logic.update_(typePath.value, data);
    else await logic.add(typePath.value, data);
    MessagePlugin.success(isEdit.value ? '编辑成功' : '新增成功');
    formVisible.value = false;
    await loadData();
    return true;
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) formErrors[item.field] = item.message;
      formError.value = ex.message || '操作失败';
    } else {
      formError.value = ex instanceof Error ? ex.message : '操作失败';
    }
    MessagePlugin.error(formError.value);
    return false;
  } finally {
    formLoading.value = false;
  }
}

// ── 详情 ──
async function openDetail(row: Record<string, unknown>) {
  Object.keys(detailData).forEach((key) => delete detailData[key]);
  Object.assign(detailData, row);
  detailVisible.value = true;
  const id = readRowId(row);
  setAiPageContext({ page: 'detail', mode: 'edit', id: id ?? 0, query: currentQuery() });
  if (id == null) return;
  try {
    const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
    if (detail && typeof detail === 'object') Object.assign(detailData, detail);
  } catch {
    // 详情接口失败时保留行数据
  }
}

function detailLink(field: DataField) {
  return resolveFieldLink(field, detailData);
}

// ── 删除 / 恢复 ──
const softDeleteField = computed(() =>
  allListFields.value.find((field) => ['deleted', 'isdeleted'].includes((field.name ?? '').toLowerCase()))?.name,
);

function isDeletedRow(row: Record<string, unknown>): boolean {
  const name = softDeleteField.value;
  if (!name) return false;
  const value = rawFieldValue(row, { name } as DataField);
  return value === true || value === 1 || value === '1' || value === 'True' || value === 'true';
}

async function handleDelete(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null) return;
  try {
    await logic.remove(typePath.value, id);
    MessagePlugin.success('删除成功');
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
  }
}

async function handleRestore(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null) return;
  try {
    await logic.restore(typePath.value, id);
    MessagePlugin.success('恢复成功');
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '恢复失败');
  }
}

async function handleBatchDelete() {
  if (!selectedKeys.value.length) return;
  try {
    await logic.deleteSelect(typePath.value, selectedKeys.value);
    MessagePlugin.success('批量删除成功');
    selectedKeys.value = [];
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '批量删除失败');
  }
}

// ── 导出 / 导入 ──
function handleExport(format: string) {
  if (!format) return;
  window.open(logic.getExportUrl(typePath.value, format), '_blank');
}

const importInput = ref<HTMLInputElement | null>(null);
const actionInput = ref<HTMLInputElement | null>(null);

function chooseImport() {
  importInput.value?.click();
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const res = await logic.importFile(typePath.value, file);
    MessagePlugin.success(res.message || '导入成功');
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '导入失败');
  }
}// ── 自定义工具栏 ──
function toolbarButtonTheme(item: ToolbarItem): 'default' | 'primary' | 'danger' | 'warning' | 'success' {
  const type = (item.type ?? '').toLowerCase();
  if (type === 'primary' || type === 'danger' || type === 'warning' || type === 'success') return type;
  return 'default';
}

function currentQuery(): Record<string, unknown> {
  return buildSearchParams(searchFields.value, searchForm);
}

function withSelectedParams(item: ToolbarItem): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const name of item.include ?? []) {
    if (name.toLowerCase() === 'keys') {
      // 后端约定：keys 为选中行主键的逗号串（MenuController.RefreshName 等）
      params.keys = selectedKeys.value.join(',');
    } else {
      params[name] = (searchForm as Record<string, unknown>)[name] ?? currentQuery()[name];
    }
  }
  return params;
}

function runDataAction(field: DataField, record: Record<string, unknown>) {
  const id = readRowId(record);
  const action = field.dataAction ?? '';
  if (!action) return;
  const params = id == null ? {} : { id };
  return api.client
    .request({ url: `${typePath.value}/${action}`, method: 'POST', params })
    .then(() => {
      MessagePlugin.success('操作成功');
      return loadData();
    })
    .catch((ex: unknown) => MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败'));
}

function runToolbarItem(item: ToolbarItem) {
  if (item.requiresSelection && !selectedKeys.value.length) {
    MessagePlugin.warning('请先选择数据');
    return;
  }
  const exec = async () => {
    if (item.kind === 'link') {
      const url = item.url ?? '';
      const query = item.appendQuery ? new URLSearchParams(currentQuery() as any).toString() : '';
      const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
      window.open(target, item.target || '_self');
      return;
    }
    if (item.kind === 'upload') {
      pendingAction.value = item;
      actionInput.value?.click();
      return;
    }
    const params = withSelectedParams(item);
    const method = (item.method || 'GET').toUpperCase();
    try {
      await api.client.request({
        url: `${typePath.value}/${item.action}`,
        method,
        params: method === 'GET' ? params : undefined,
        data: method === 'GET' ? undefined : params,
      });
      MessagePlugin.success('操作成功');
      await loadData();
    } catch (ex) {
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };

  if (item.confirm) {
    if (!window.confirm(item.confirm)) return;
  }
  void exec();
}

const pendingAction = ref<ToolbarItem | null>(null);

async function onActionFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const item = pendingAction.value;
  pendingAction.value = null;
  if (!file || !item) return;
  const form = new FormData();
  form.append('file', file);
  try {
    await api.client.request({
      url: `${typePath.value}/${item.action}`,
      method: 'POST',
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    MessagePlugin.success('上传成功');
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '上传失败');
  }
}

// ── 高级（开发模式 + 系统管理员） ──
function handleDevelop(data: { value?: string | number }) {
  const act = String(data.value ?? '');
  if (!act) return;
  const run = async () => {
    try {
      const res = await api.client.get(`${typePath.value}/Develop`, { params: { act } });
      MessagePlugin.success((res.data as { message?: string })?.message || '操作成功');
      if (act !== 'Backup') await loadData();
    } catch (ex) {
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };
  if (act === 'Clear' && !window.confirm('将清空当前实体全部数据，且不可恢复，确认继续？')) return;
  void run();
}

function onRowDblclick(context: any) {
  if (state.pageSetting?.enableTableDoubleClick === false) return;
  const row = context?.row ?? context;
  if (!row || typeof row !== 'object') return;
  if (canEdit.value) openEdit(row);
  else void openDetail(row);
}

function statValue(field: DataField): string {
  if (!statData.value) return '';
  const value = rawFieldValue(statData.value, field);
  if (value === null || value === undefined || value === '') return '';
  return formatFieldValue(field, value);
}

// ── AI 助手上下文与填表桥接 ──
let unregisterAiFill: (() => void) | null = null;

// AI 填表目标常驻注册：表单弹窗打开时直接回填；列表页收到时自动打开新增弹窗
watch([formVisible, detailVisible], ([form, detail]) => {
  if (!form && !detail && !configMode.value) setAiPageContext({ page: 'list', mode: 'add', id: 0, query: currentQuery() });
});

// ── 生命周期 ──
watch(typePath, () => {
  pagination.current = 1;
  Object.keys(searchForm).forEach((key) => delete searchForm[key]);
  state.listFields = [];
  state.searchFields = [];
  state.addFields = [];
  state.editFields = [];
  state.detailFields = [];
  state.tableData = [];
  allListFields.value = [];
  tableData.value = [];
  statData.value = null;
  chartList.value = [];
  selectedKeys.value = [];
  viewMode.value = 'table';
  resetAiPageContext();
  void loadMeta();
});

onMounted(() => {
  unregisterAiFill = registerAiFillTarget(applyAiValues);
  void loadMeta();
  window.addEventListener('resize', onChartResize);
});

onBeforeUnmount(() => {
  unregisterAiFill?.();
  resetAiPageContext();
  window.removeEventListener('resize', onChartResize);
  if (chartTimer) clearTimeout(chartTimer);
  for (const instance of chartInstances.value) instance?.dispose();
});
</script>

<style scoped>
.dynamic-page {
  padding: 0 4px 16px;
}
.page-loading {
  display: block;
  padding: 48px 0;
}
.page-alert {
  margin-bottom: 12px;
}
.config-card {
  margin-bottom: 16px;
}
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.chart-card {
  margin-bottom: 16px;
}
.chart-item {
  width: 100%;
  height: 400px;
}
.stat-row {
  padding: 8px 16px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: 4px;
  margin-top: 8px;
}
.stat-title {
  font-weight: 600;
}
.stat-item {
  margin-left: 16px;
  font-size: 13px;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.form-grid :deep(.t-form__item) {
  min-width: 0;
}
.form-grid :deep(.wide) {
  grid-column: span 2;
}
.form-grid :deep(.t-form__controls-content) {
  flex-wrap: wrap;
}
.field-description {
  flex: 0 0 100%;
  margin-top: 4px;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  line-height: 1.4;
}
.field-error {
  flex: 0 0 100%;
  margin-top: 4px;
  font-size: 12px;
  color: var(--td-error-color);
}
.detail-value {
  white-space: pre-wrap;
  word-break: break-all;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
.hidden-input {
  display: none;
}
.cell-link {
  color: var(--td-brand-color);
  text-decoration: none;
}
.cell-link:hover {
  text-decoration: underline;
}
.cell-image {
  max-width: 64px;
  max-height: 40px;
  border-radius: 4px;
}
.cell-color-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.cell-color {
  display: inline-block;
  width: 14px;
  height: 14px;
  border-radius: 3px;
  border: 1px solid var(--td-component-border);
}
.cell-icon {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.cell-dict {
  color: var(--td-text-color-primary);
}
:deep(.op-links) {
  display: flex;
  gap: 10px;
}
:deep(.op-link) {
  color: var(--td-brand-color);
  cursor: pointer;
}
:deep(.op-link.op-danger) {
  color: var(--td-error-color);
}
:deep(.op-link:hover) {
  text-decoration: underline;
}
@media (max-width: 767px) {
  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .form-grid :deep(.wide) {
    grid-column: span 1;
  }
}
</style>
