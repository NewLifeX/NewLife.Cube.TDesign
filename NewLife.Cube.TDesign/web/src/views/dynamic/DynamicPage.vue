<template>
  <div class="dynamic-page">
    <!-- 首次加载骨架 -->
    <t-skeleton v-if="initializing" class="page-skeleton" theme="text" :row-col="skeletonRows" />

    <!-- 元数据不可用：说明页 + 可操作入口，避免白屏/404 -->
    <StatusPage
      v-else-if="metaError"
      code="—"
      :title="$t('页面暂不支持')"
      :description="metaError"
    >
      <t-button theme="primary" :loading="initializing" @click="reloadMeta">{{ $t('重新加载') }}</t-button>
      <t-button variant="outline" @click="router.push('/home')">{{ $t('返回首页') }}</t-button>
      <t-button variant="outline" @click="copyAddress">{{ $t('复制地址') }}</t-button>
    </StatusPage>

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
                :required-mark="isRequired(field)"
                :class="{ wide: isWideField(field) }"
                :status="configErrors[field.name] ? 'error' : undefined"
              >
                <FieldInput :field="field" v-model="configData[formKeyOf(field, configData)]" :disabled="!canEdit" :upload-type="typePath" />
                <div v-if="isHintField(field)" class="field-description">{{ field.description }}</div>
                <div v-if="configErrors[field.name]" class="field-error">{{ configErrors[field.name] }}</div>
              </t-form-item>
            </div>
          </t-form>
          <t-space v-if="canEdit">
            <t-button theme="primary" :loading="configSaving" @click="saveConfig">{{ $t('保存') }}</t-button>
            <t-button variant="outline" :loading="configLoading" @click="loadConfigData">{{ $t('重置') }}</t-button>
          </t-space>
          <t-alert v-else theme="info" :message="$t('当前账号没有修改权限')" />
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

        <t-alert v-if="dataError" theme="error" :message="dataError" class="page-alert">
          <template #operation>
            <t-button size="small" variant="outline" @click="refresh">{{ $t('重试') }}</t-button>
          </template>
        </t-alert>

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
          <t-empty v-else :description="$t('暂无图表数据')" />
        </t-card>

        <!-- 工具栏 -->
        <div class="toolbar">
          <t-space wrap>
            <t-button v-if="showAdd" theme="primary" @click="openAdd">
              <template #icon><add-icon /></template>
              {{ $t('新增') }}
            </t-button>
            <t-button v-if="showDelete && selectable" theme="danger" variant="outline" :disabled="!selectedKeys.length" @click="confirmBatchDelete">
              <template #icon><delete-icon /></template>
              {{ $t('删除选中') }}
            </t-button>
            <t-tooltip :content="deleteAllEnabled ? '按当前查询条件删除全部匹配行' : '请先设置查询条件'">
              <t-button v-if="showDelete" theme="danger" variant="text" :disabled="!deleteAllEnabled" @click="confirmDeleteAll">
                {{ $t('删除全部') }}
              </t-button>
            </t-tooltip>
            <t-button variant="outline" @click="refresh">
              <template #icon><refresh-icon /></template>
              {{ $t('刷新') }}
            </t-button>
            <t-button variant="outline" @click="toggleView">
              {{ viewMode === 'table' ? $t('图表') : $t('表格') }}
            </t-button>
            <ColumnSetting v-if="allListFields.length" v-model="columnPrefs" :fields="allListFields" @change="onColumnPrefsChange" />
            <t-dropdown v-if="state.canDevelop" :options="developOptions" trigger="click" @click="handleDevelop">
              <t-button theme="warning" variant="outline">
                <template #icon><chart-icon /></template>
                {{ $t('高级') }}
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
              <template v-if="item.icon" #icon><component :is="resolveIconComponent(item.icon)" /></template>
              {{ item.displayName || item.name }}
            </t-button>
            <t-dropdown v-if="showExport" :options="exportOptions" trigger="click" @click="(v: any) => handleExport(String(v.value ?? ''))">
              <t-button variant="outline">
                <template #icon><upload-icon /></template>
                {{ $t('导出') }}
              </t-button>
            </t-dropdown>
            <t-button v-if="showImport" variant="outline" @click="chooseImport">
              <template #icon><download-icon /></template>
              {{ $t('导入') }}
            </t-button>
            <input ref="importInput" type="file" class="hidden-input" :accept="importAccept" @change="onImportFile" />
            <input ref="actionInput" type="file" class="hidden-input" :accept="actionAccept" @change="onActionFile" />
          </t-space>
        </div>

        <!-- 批量操作条 -->
        <div v-if="selectedKeys.length" class="batch-bar">
          <span class="batch-count">{{ $t('已选') }} {{ selectedKeys.length }} {{ $t('项') }}</span>
          <t-space wrap>
            <t-button v-if="enableField && showEdit" size="small" variant="outline" @click="confirmBatchEnable(true)">{{ $t('批量启用') }}</t-button>
            <t-button v-if="enableField && showEdit" size="small" variant="outline" @click="confirmBatchEnable(false)">{{ $t('批量停用') }}</t-button>
            <t-button v-if="showDelete" size="small" theme="danger" variant="outline" @click="confirmBatchDelete">{{ $t('批量删除') }}</t-button>
            <t-button
              v-for="item in selectedToolbar"
              :key="'sel-' + item.name"
              size="small"
              variant="outline"
              :theme="toolbarButtonTheme(item)"
              @click="runToolbarItem(item)"
            >
              {{ item.displayName || item.name }}
            </t-button>
            <t-button size="small" variant="text" @click="selectedKeys = []">{{ $t('取消选择') }}</t-button>
          </t-space>
        </div>

        <!-- 数据表格：窄屏横向滚动，操作列固定 -->
        <div class="cube-table-scroll">
          <t-table
            v-show="viewMode === 'table'"
            :data="tableData"
            :columns="columns"
            :loading="loading"
            :row-key="rowKeyName"
            :pagination="pagination"
            :selected-row-keys="selectable ? selectedKeys : undefined"
            :tree="treeField ? { childrenKey: 'children', treeNodeColumnIndex: 0 } : undefined"
            :expanded-tree-nodes="expandedTreeNodes"
            :row-class-name="rowClassName"
            bordered
            stripe
            @page-change="onPageChange"
            @select-change="onSelect"
            @sort-change="onSortChange"
            @row-dblclick="onRowDblclick"
            @expanded-tree-nodes-change="(keys: any[]) => (expandedTreeNodes = keys)"
          >
            <template #empty>
              <t-empty :description="hasConditions ? '没有匹配的数据' : '暂无数据'">
                <t-button v-if="hasConditions" size="small" variant="outline" @click="handleReset">{{ $t('清空筛选') }}</t-button>
              </t-empty>
            </template>
          </t-table>
        </div>

        <!-- 统计行：按列对齐，主键列显示“总计” -->
        <div v-if="showFooter && statData" class="stat-row">
          <div
            v-for="field in displayFields"
            :key="'stat-' + field.name"
            class="stat-cell"
            :style="statCellStyle(field)"
          >
            <template v-if="isPkField(field)"><span class="stat-total">{{ $t('总计') }}</span></template>
            <template v-else-if="statValue(field)">
              <span class="stat-label">{{ field.header || field.displayName || field.name }}</span>
              <span class="stat-value">{{ statValue(field) }}</span>
            </template>
          </div>
          <div class="stat-cell stat-op" />
        </div>
      </template>
    </template>

    <!-- 新增 / 编辑弹窗 -->
    <t-dialog
      v-if="formVisible"
      v-model:visible="formVisible"
      class="cube-form-dialog"
      :header="isEdit ? $t('编辑') : $t('新增')"
      :footer="false"
      :close-btn="false"
      :close-on-overlay-click="false"
      :close-on-esc-keydown="false"
      @close="requestCloseForm"
    >
      <t-alert v-if="formError" theme="error" :message="formError" class="page-alert" />
      <t-form :data="formData" label-align="top">
        <template v-for="group in formGroups" :key="group.key">
          <t-divider v-if="formGroups.length > 1" align="left">{{ group.category }}</t-divider>
          <div class="form-grid">
            <t-form-item
              v-for="field in group.fields"
              :key="field.name"
              :label="field.displayName || field.name"
              :required-mark="isRequired(field)"
              :class="{ wide: isWideField(field), 'has-error': !!formErrors[field.name] }"
              :status="formErrors[field.name] ? 'error' : undefined"
            >
              <FieldInput
                :field="field"
                v-model="formData[formKeyOf(field, formData)]"
                :disabled="isFieldReadonly(field)"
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
      <div class="dialog-actions form-dialog-actions">
        <span class="required-hint">{{ $t('* 为必填') }}</span>
        <div class="dialog-actions-buttons">
          <t-button variant="outline" @click="requestCloseForm">{{ $t('取消') }}</t-button>
          <t-button theme="primary" :loading="formLoading" @click="submitForm">{{ $t('保存') }}</t-button>
        </div>
      </div>
    </t-dialog>

    <!-- 详情弹窗 -->
    <t-dialog v-if="detailVisible" v-model:visible="detailVisible" :header="$t('详情')" width="720px" :footer="false">
      <template v-for="group in detailGroups" :key="group.key">
        <t-divider v-if="detailGroups.length > 1" align="left">{{ group.category }}</t-divider>
        <t-descriptions :column="1" bordered>
          <t-descriptions-item v-for="field in group.fields" :key="field.name" :label="field.displayName || field.name">
            <template v-if="detailLink(field)">
              <a :href="detailLink(field)!.href" :target="detailLink(field)!.target" rel="noopener noreferrer">
                {{ detailLink(field)!.text }}
              </a>
            </template>
            <template v-else-if="isImageField(field) && rawFieldValue(detailData, field)">
              <img :src="String(rawFieldValue(detailData, field))" alt="" class="detail-image" />
            </template>
            <template v-else-if="isFileField(field) && rawFieldValue(detailData, field)">
              <a :href="String(rawFieldValue(detailData, field))" target="_blank" rel="noopener noreferrer">{{ $t('下载附件') }}</a>
            </template>
            <template v-else-if="isHtmlField(field)">
              <div class="detail-html" v-html="sanitizeHtml(rawFieldValue(detailData, field))"></div>
            </template>
            <template v-else-if="isMarkdownField(field)">
              <div class="detail-html" v-html="renderAiMarkdown(String(rawFieldValue(detailData, field) ?? ''))"></div>
            </template>
            <template v-else-if="isJsonField(field)">
              <pre class="detail-json">{{ formatJsonText(rawFieldValue(detailData, field)) }}</pre>
            </template>
            <template v-else>
              <span class="detail-value">{{ formatFieldValue(field, rawFieldValue(detailData, field)) || '-' }}</span>
            </template>
          </t-descriptions-item>
        </t-descriptions>
      </template>
    </t-dialog>

    <!-- 危险操作确认 -->
    <t-dialog v-model:visible="danger.visible" :header="danger.title" width="460px" :footer="false" :close-on-overlay-click="false">
      <p class="danger-message">{{ danger.message }}</p>
      <ul v-if="danger.details && danger.details.length" class="danger-details">
        <li v-for="(item, index) in danger.details" :key="index">{{ item }}</li>
      </ul>
      <t-input
        v-if="danger.word"
        v-model="danger.input"
        class="danger-input"
        :placeholder="`请输入「${danger.word}」确认`"
        clearable
      />
      <div class="dialog-actions">
        <t-button variant="outline" @click="danger.visible = false">{{ $t('取消') }}</t-button>
        <t-button
          theme="danger"
          :loading="danger.loading"
          :disabled="!!danger.word && danger.input.trim() !== danger.word"
          @click="confirmDanger"
        >
          {{ $t('确定') }}
        </t-button>
      </div>
    </t-dialog>

    <!-- 导入结果 -->
    <t-dialog v-model:visible="importResult.visible" :header="$t('导入结果')" width="640px" :footer="false">
      <t-alert
        :theme="importResult.success ? (importResult.failRows ? 'warning' : 'success') : 'error'"
        :message="importResult.title"
      />
      <t-descriptions :column="2" bordered size="small" class="import-detail">
        <t-descriptions-item :label="$t('文件')">{{ importResult.fileName }}</t-descriptions-item>
        <t-descriptions-item :label="$t('后端消息')">{{ importResult.message || '-' }}</t-descriptions-item>
        <t-descriptions-item :label="$t('总计')">{{ importResult.total }}</t-descriptions-item>
        <t-descriptions-item :label="$t('成功')">{{ importResult.successRows }}</t-descriptions-item>
        <t-descriptions-item :label="$t('无效')">{{ importResult.invalidRows }}</t-descriptions-item>
        <t-descriptions-item :label="$t('失败')">{{ importResult.failRows }}</t-descriptions-item>
      </t-descriptions>
      <div v-if="importResult.errors.length" class="import-errors">
        <div class="import-errors__head">
          <span class="import-errors__title">{{ $t('失败明细（') }}{{ importResult.errors.length }} {{ $t('行）') }}</span>
          <t-button size="small" variant="outline" @click="downloadImportErrors">{{ $t('下载失败行 CSV') }}</t-button>
        </div>
        <t-table
          :data="importResult.errors"
          :columns="importErrorColumns"
          row-key="key"
          size="small"
          bordered
          :max-height="220"
          :pagination="undefined"
        />
      </div>
      <p v-else class="import-tip">{{ $t('没有失败行。') }}</p>
      <p class="import-tip">{{ $t('支持 Excel / Csv / Json / Zip；失败行请修正后重新导入，或先导出对照列头。') }}</p>
      <div class="dialog-actions">
        <t-button theme="primary" @click="importResult.visible = false">{{ $t('知道了') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, h, markRaw, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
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
import StatusPage from '@/components/StatusPage.vue';
import { registerAiFillTarget } from '@/utils/aiFormBridge';
import { resetAiPageContext, setAiPageContext } from '@/utils/aiContext';
import { renderAiMarkdown } from '@/utils/aiMarkdown';
import {
  cellClassOf,
  cellColorOf,
  formatFieldValue,
  formatJsonText,
  isAreaField,
  isColorField,
  isFileField,
  isHtmlField,
  isIconField,
  isImageField,
  isIpField,
  isJsonField,
  isMarkdownField,
  isMultiSelectField,
  isPasswordField,
  isVirtualField,
  rawFieldValue,
  resolveFieldLink,
  resolveRowClass,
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
import { getCellRenderer, getToolbarRenderer, registerToolbarRenderer } from '@/utils/renderers';
import { sanitizeHtml } from '@/utils/sanitize';
import { buildSearchParams, describeSearchConditions, hasSearchConditions } from '@/utils/search';
import { buildTreeRows, collectTreeKeys, detectTreeField } from '@/utils/tree';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const typePath = computed(() => '/' + ((route.params.type as string[]) || []).join('/'));

const skeletonRows = Array.from({ length: 6 }, () => ({ width: '100%' }));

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
const configErrors = reactive<Record<string, string>>({});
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
  pageSizeOptions: [8, 10, 20, 50, 100],
});
const viewMode = ref<'table' | 'chart'>('table');

// ── 搜索 ──
const searchForm = reactive<Record<string, unknown>>({});
const searchFields = computed(() => state.searchFields.map((item) => item.field));
const showSearch = computed(() => state.pageSetting?.enableNavbar !== false);
const hasConditions = computed(() => hasSearchConditions(currentQuery()));

// ── 表单 ──
const formVisible = ref(false);
const isEdit = ref(false);
const formLoading = ref(false);
const formError = ref('');
const formData = reactive<Record<string, unknown>>({});
const formErrors = reactive<Record<string, string>>({});
const formRecordId = ref<string | number | undefined>();
const formDirty = ref(false);
/** 弹窗打开/回填期间暂停“未保存”标记，避免刚打开就提示离开确认 */
const suppressDirty = ref(false);

const formFields = computed(() => {
  const mappings = isEdit.value ? state.editFields : state.addFields;
  const fields = mappings.map((item) => item.field);
  return fields.length ? fields : [...state.addFields, ...state.editFields].map((item) => item.field);
});

/** 按 Category 分组：未分类字段归入默认组并置首，默认组键为空串，避免与同名分类合并 */
function groupByCategory(fields: DataField[], filter?: (field: DataField) => boolean) {
  const map = new Map<string, DataField[]>([['', []]]);
  for (const field of fields) {
    if (filter && !filter(field)) continue;
    const key = field.category?.trim() || '';
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(field);
  }
  if (!map.get('')!.length) map.delete('');
  return Array.from(map.entries()).map(([key, groupFields]) => ({ key, category: key || $t('基本信息'), fields: groupFields }));
}

const formGroups = computed(() => groupByCategory(formFields.value, (field) => isFieldVisible(field, formData)));

// ── 详情 ──
const detailVisible = ref(false);
const detailData = reactive<Record<string, unknown>>({});
const detailFields = computed(() => {
  const fields = state.detailFields.map((item) => item.field);
  return fields.length ? fields : allListFields.value;
});
const detailGroups = computed(() => groupByCategory(detailFields.value));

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
const customToolbar = computed(() => state.toolbar ?? []);
const selectedToolbar = computed(() =>
  customToolbar.value.filter((item) => item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys')),
);
const enableField = computed(() =>
  allListFields.value.find((field) => ['enable', 'isenable', 'enabled'].includes((field.name ?? '').toLowerCase())),
);
const exportOptions = EXPORT_FORMATS.map((item) => ({ content: item.label, value: item.key }));
const developOptions = [
  { content: '备份数据', value: 'Backup' },
  { content: '备份并导出', value: 'BackupAndExport' },
  { content: '还原备份', value: 'Restore' },
  { content: '清空数据表', value: 'Clear' },
];
const deleteAllEnabled = computed(() => showDelete.value && hasConditions.value);
const importAccept = '.xlsx,.xls,.csv,.json,.zip';
const actionAccept = ref('');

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

function isFieldReadonly(field: DataField): boolean {
  return field.readOnly === true || field.primaryKey === true;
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
}

// ── 表格列 ──
const rowKeyName = computed(() => resolveRowKeyName(tableData.value));

const columns = computed(() => {
  const list: any[] = displayFields.value.map((field) => ({
    colKey: field.name,
    title: field.header || field.displayName || field.name,
    width: resolveColumnWidth(field),
    align: resolveColumnAlign(field),
    ellipsis: !isHtmlField(field) && !isMarkdownField(field),
    sortable: true,
    fixed: field.fixed,
    cell: (_h: any, { row }: any) => cellRender(field, row),
  }));
  // 多选列必须显式声明，否则 t-table 只有行选择样式而没有勾选框，批量操作无法触达
  if (selectable.value) {
    list.unshift({ colKey: 'row-select', type: 'multiple', width: 50, align: 'center', fixed: 'left' });
  }
  list.push({
    colKey: 'operations',
    title: $t('操作'),
    width: 190,
    align: 'left',
    fixed: 'right',
    cell: (_h: any, { row }: any) => operationCell(row),
  });
  return list;
});

/** 操作列：详情 / 编辑 / 删除（软删除行显示恢复） */
function operationCell(row: Record<string, unknown>) {
  const buttons: any[] = [h('a', { class: 'op-link', onClick: () => void openDetail(row) }, $t('详情'))];
  if (showEdit.value) {
    buttons.push(h('a', { class: 'op-link', onClick: () => void openEdit(row) }, $t('编辑')));
  }
  if (showDelete.value && !isDeletedRow(row)) {
    buttons.push(h('a', { class: 'op-link op-danger', onClick: () => confirmDelete(row) }, $t('删除')));
  }
  if (isDeletedRow(row)) {
    buttons.push(h('a', { class: 'op-link', onClick: () => void handleRestore(row) }, $t('恢复')));
  }
  return h('div', { class: 'op-links' }, buttons);
}

function rowClassName({ row }: { row: Record<string, unknown> }): string {
  return resolveRowClass(displayFields.value, row);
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
    return h('img', {
      class: 'cell-image',
      src: String(value),
      alt: '',
      loading: 'lazy',
      style: { width: '28px', height: '28px', maxWidth: '28px', maxHeight: '28px', objectFit: 'cover', borderRadius: '50%' },
    });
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
  if (isPasswordField(field)) {
    return h('span', { class: 'cell-password' }, '******');
  }
  if (isIpField(field)) {
    return h('span', { class: 'cell-ip', title: field.description || String(value ?? '') }, String(value ?? ''));
  }
  if (isMultiSelectField(field) && value) {
    const labels = String(value)
      .split(',')
      .map((item) => field.dataSource?.[item.trim()] ?? item.trim())
      .filter(Boolean);
    if (labels.length) {
      return h(
        'span',
        { class: 'cell-tags' },
        labels.map((label) => h('span', { class: 'cell-tag' }, label)),
      );
    }
  }
  if (isAreaField(field)) {
    return h('span', formatFieldValue(field, value));
  }

  // 注册渲染器优先；preset / 后端 view 指定
  const renderer = getCellRenderer(field.view) ?? (isVirtualField(field) ? getCellRenderer('virtual') : undefined);
  if (renderer) {
    const rendered = renderer(field, { row: record, value });
    if (rendered !== null && rendered !== undefined) return rendered;
  }

  const text = formatFieldValue(field, value);
  const color = cellColorOf(field);
  const extraClass = cellClassOf(field);
  return h('span', { class: extraClass || undefined, style: color ? { color } : undefined }, text);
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
      configFields.value = rawEdit?.length ? rawEdit : (rawAdd ?? []);
      configTitle.value = meta.entity?.displayName || meta.entity?.name || '系统配置';
      const perms = userStore.getMenuPermission(typePath.value);
      const isSystem = !!(userStore.userInfo as { isSystemAdmin?: boolean } | null)?.isSystemAdmin;
      state.canEdit = isSystem || Object.keys(perms).length === 0 || '4' in perms;
      setAiPageContext({ page: 'form', mode: 'edit', id: 0, query: {} });
      await loadConfigData();
      return;
    }
    if (!Array.isArray(meta.list)) {
      metaError.value = '页面元数据不完整：该控制器可能不是实体页，或未提供 /meta。可返回首页或复制地址给管理员排查。';
      return;
    }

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

function reloadMeta() {
  void loadMeta();
}

function copyAddress() {
  const url = window.location.href;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(
      () => MessagePlugin.success($t('地址已复制')),
      () => MessagePlugin.warning(url),
    );
  } else {
    MessagePlugin.info(url);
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
  Object.keys(configErrors).forEach((key) => delete configErrors[key]);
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
  configError.value = '';
  const errors = validateFields(configFields.value, configData);
  Object.keys(configErrors).forEach((key) => delete configErrors[key]);
  if (errors.length) {
    for (const item of errors) configErrors[item.field] = item.message;
    configError.value = formatFieldErrors(errors);
    MessagePlugin.warning(configError.value);
    return;
  }
  configSaving.value = true;
  try {
    const data: Record<string, unknown> = {};
    for (const field of configFields.value) {
      const key = formKeyOf(field, configData);
      if (key in configData) data[field.mapField || field.name] = normalizeFieldValue(field, configData[key]);
    }
    await api.client.put(typePath.value, data);
    MessagePlugin.success($t('保存成功'));
    await loadConfigData();
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) configErrors[item.field] = item.message;
    }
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

function onSelect(keys: (string | number)[]) {
  selectedKeys.value = keys;
}

// ── 危险操作确认 ──
const danger = reactive({
  visible: false,
  title: '',
  message: '',
  details: [] as string[],
  word: '',
  input: '',
  loading: false,
  action: null as null | (() => Promise<void> | void),
});

function openDanger(options: {
  title: string;
  message: string;
  details?: string[];
  word?: string;
  action: () => Promise<void> | void;
}) {
  danger.visible = true;
  danger.title = options.title;
  danger.message = options.message;
  danger.details = options.details ?? [];
  danger.word = options.word ?? '';
  danger.input = '';
  danger.loading = false;
  danger.action = options.action;
}

async function confirmDanger() {
  if (danger.word && danger.input.trim() !== danger.word) return;
  danger.loading = true;
  try {
    await danger.action?.();
    danger.visible = false;
  } finally {
    danger.loading = false;
  }
}

function confirmDelete(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null) return;
  const label = String(rawFieldValue(row, allListFields.value[0] ?? { name: state.pkField }) ?? id);
  openDanger({
    title: '删除确认',
    message: `确认删除「${label}」？`,
    action: async () => {
      await handleDelete(row);
    },
  });
}

function confirmBatchDelete() {
  if (!selectedKeys.value.length) return;
  openDanger({
    title: '批量删除',
    message: `将删除选中的 ${selectedKeys.value.length} 条数据，操作不可撤销。`,
    word: '删除',
    action: async () => {
      await handleBatchDelete();
    },
  });
}

function confirmDeleteAll() {
  const params = currentQuery();
  if (!hasSearchConditions(params)) {
    MessagePlugin.warning($t('请先设置查询条件'));
    return;
  }
  const details = describeSearchConditions(searchFields.value, searchForm);
  openDanger({
    title: '按条件删除全部',
    message: '将删除当前查询条件匹配的全部数据，操作不可撤销。',
    details,
    word: '删除全部',
    action: async () => {
      try {
        await logic.deleteAll(typePath.value, params);
        MessagePlugin.success($t('已按条件删除'));
        await loadData();
      } catch (ex) {
        MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
      }
    },
  });
}

function confirmBatchEnable(enable: boolean) {
  if (!selectedKeys.value.length) return;
  const field = enableField.value;
  if (!field) return;
  openDanger({
    title: enable ? '批量启用' : '批量停用',
    message: `将${enable ? '启用' : '停用'}选中的 ${selectedKeys.value.length} 条数据。`,
    action: async () => {
      const results = await Promise.allSettled(
        selectedKeys.value.map((id) => logic.update_(typePath.value, { [state.pkField]: id, [field.mapField || field.name]: enable })),
      );
      const failed = results.filter((item) => item.status === 'rejected').length;
      if (failed) MessagePlugin.warning(`${results.length - failed} 条成功，${failed} 条失败`);
      else MessagePlugin.success(`${results.length} 条已${enable ? '启用' : '停用'}`);
      selectedKeys.value = [];
      await loadData();
    },
  });
}

// ── 新增 / 编辑 ──
function clearForm() {
  suppressDirty.value = true;
  Object.keys(formData).forEach((key) => delete formData[key]);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  formError.value = '';
  formRecordId.value = undefined;
  void nextTick(() => {
    suppressDirty.value = false;
    formDirty.value = false;
  });
}

/** 回填完成后再恢复脏检查 */
function markFormClean() {
  suppressDirty.value = true;
  formDirty.value = false;
  void nextTick(() => {
    suppressDirty.value = false;
    formDirty.value = false;
  });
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

async function openEdit(row: Record<string, unknown>) {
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
  formDirty.value = false;
  setAiPageContext({ page: 'form', mode: 'edit', id: id ?? 0, query: currentQuery() });
  markFormClean();

  // 列表投影可能缺少部分字段（如必填的扩展字段），用详情补齐，避免“编辑后必填为空”
  if (id != null) {
    try {
      const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
      if (detail && typeof detail === 'object') {
        suppressDirty.value = true;
        for (const field of formFields.value) {
          const sourceKey = resolveModelKey(field, detail);
          const value = field.mapField ? detail[sourceKey] ?? detail[field.name] : detail[sourceKey];
          if (value !== undefined) formData[formKeyOf(field, formData)] = toFormValue(field, value);
        }
        markFormClean();
      }
    } catch {
      // 详情失败时保留列表行数据
    } finally {
      suppressDirty.value = false;
    }
  }
}

/** 关闭表单：有改动时二次确认，避免误丢数据 */
function requestCloseForm() {
  if (!formDirty.value) {
    formVisible.value = false;
    return;
  }
  if (!window.confirm($t('表单尚未保存，确认关闭？'))) return;
  formVisible.value = false;
}

watch(
  formData,
  () => {
    if (formVisible.value && !suppressDirty.value) formDirty.value = true;
  },
  { deep: true },
);

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!formVisible.value || !formDirty.value) return;
  event.preventDefault();
  event.returnValue = '';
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

function scrollToFirstError() {
  nextTick(() => {
    const el = document.querySelector('.dynamic-page .has-error');
    if (el instanceof HTMLElement) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });
}

async function submitForm(): Promise<boolean> {
  formError.value = '';
  const errors = validateFields(formFields.value, formData);
  Object.keys(formErrors).forEach((key) => delete formErrors[key]);
  if (errors.length) {
    for (const item of errors) formErrors[item.field] = item.message;
    formError.value = formatFieldErrors(errors);
    MessagePlugin.warning(formError.value);
    scrollToFirstError();
    return false;
  }

  formLoading.value = true;
  try {
    const data = buildSubmitData(formFields.value, formData, state.pkField, isEdit.value);
    if (isEdit.value) await logic.update_(typePath.value, data);
    else await logic.add(typePath.value, data);
    MessagePlugin.success(isEdit.value ? '编辑成功' : '新增成功');
    formVisible.value = false;
    markFormClean();
    await loadData();
    return true;
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) {
        const field = formFields.value.find(
          (candidate) =>
            candidate.name.toLowerCase() === item.field.toLowerCase() ||
            (candidate.mapField || '').toLowerCase() === item.field.toLowerCase(),
        );
        formErrors[field?.name ?? item.field] = item.message;
      }
      formError.value = ex.message || '操作失败';
    } else {
      formError.value = ex instanceof Error ? ex.message : '操作失败';
    }
    MessagePlugin.error(formError.value);
    scrollToFirstError();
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
    MessagePlugin.success($t('删除成功'));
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
    MessagePlugin.success($t('恢复成功'));
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '恢复失败');
  }
}

async function handleBatchDelete() {
  if (!selectedKeys.value.length) return;
  try {
    await logic.deleteSelect(typePath.value, selectedKeys.value);
    MessagePlugin.success($t('批量删除成功'));
    selectedKeys.value = [];
    await loadData();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '批量删除失败');
  }
}

// ── 导出 / 导入 ──
const EXPORT_EXT: Record<string, string> = { Excel: 'xlsx', Csv: 'csv', Json: 'json', Xml: 'xml', Zip: 'zip' };

async function handleExport(format: string) {
  if (!format) return;
  const params: Record<string, unknown> = { format, ...currentQuery() };
  try {
    MessagePlugin.info($t('正在生成导出文件...'));
    const response = await api.client.request({
      url: `${typePath.value}/export`,
      method: 'GET',
      params,
      responseType: 'blob',
    });
    const blob = response instanceof Blob ? response : ((response as unknown as { data?: Blob }).data ?? null);
    if (!blob) {
      MessagePlugin.error($t('导出失败：未收到文件流'));
      return;
    }
    const name = `${(state.entity?.name || 'export').replace(/[\\/:*?"<>|]/g, '_')}_${Date.now()}.${EXPORT_EXT[format] ?? 'dat'}`;
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    MessagePlugin.success($t('导出完成'));
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '导出失败');
  }
}

const importInput = ref<HTMLInputElement | null>(null);
const actionInput = ref<HTMLInputElement | null>(null);

/** 导入失败行（后端 C-07 逐行明细） */
interface ImportRowError {
  key: string;
  row: number;
  rowLabel: string;
  message: string;
  sheet: string;
}

const importResult = reactive({
  visible: false,
  success: false,
  title: '',
  fileName: '',
  total: 0,
  successRows: 0,
  invalidRows: 0,
  failRows: 0,
  message: '',
  errors: [] as ImportRowError[],
});

const importErrorColumns = [
  { colKey: 'rowLabel', title: '行号', width: 80, align: 'center' as const },
  { colKey: 'sheet', title: '来源', width: 150, ellipsis: true },
  { colKey: 'message', title: '原因', ellipsis: true },
];

/** 归一化后端导入报告，缺失字段按 0/空处理，兼容旧版只回 message 的响应 */
function normalizeImportReport(data: unknown) {
  const source = (data ?? {}) as Record<string, unknown>;
  const rawErrors = Array.isArray(source.errors) ? (source.errors as Array<Record<string, unknown>>) : [];
  const errors = rawErrors.map((item, index) => {
    const row = Number(item.row ?? 0) || 0;
    return {
      key: String(index),
      row,
      rowLabel: row > 0 ? String(row) : '批次',
      message: String(item.message ?? ''),
      sheet: item.sheet == null ? '' : String(item.sheet),
    };
  });
  return {
    total: Number(source.total ?? 0) || 0,
    successRows: Number(source.success ?? 0) || 0,
    invalidRows: Number(source.invalid ?? 0) || 0,
    failRows: Number(source.failed ?? errors.length) || 0,
    errors,
  };
}

function chooseImport() {
  importInput.value?.click();
}

/** 单元格转 Csv：含逗号/引号/换行时加引号并转义 */
function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 下载失败行 Csv（带 BOM，便于 Excel 打开） */
function downloadImportErrors() {
  const errors = importResult.errors;
  if (!errors.length) return;
  const header = ['行号', '来源', '原因'].map(csvCell).join(',');
  const lines = errors.map((item) => [item.row, item.sheet, item.message].map(csvCell).join(','));
  const blob = new Blob([`\uFEFF${[header, ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${importResult.fileName.replace(/\.[^.]+$/, '') || 'import'}_errors.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const res = await logic.importFile(typePath.value, file);
    const message = res.message || '导入成功';
    const report = normalizeImportReport(res.data);
    importResult.visible = true;
    importResult.success = true;
    importResult.title = '导入成功';
    importResult.fileName = file.name;
    importResult.message = message;
    importResult.total = report.total;
    importResult.successRows = report.successRows;
    importResult.invalidRows = report.invalidRows;
    importResult.failRows = report.failRows;
    importResult.errors = report.errors;
    await loadData();
  } catch (ex) {
    const message = ex instanceof Error ? ex.message : '导入失败';
    importResult.visible = true;
    importResult.success = false;
    importResult.title = '导入失败';
    importResult.fileName = file.name;
    importResult.message = message;
    importResult.total = 0;
    importResult.successRows = 0;
    importResult.invalidRows = 0;
    importResult.failRows = 0;
    importResult.errors = [];
  }
}

// ── 自定义工具栏 ──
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
    if (name.toLowerCase() === 'keys') params.keys = selectedKeys.value.join(',');
    else params[name] = (searchForm as Record<string, unknown>)[name] ?? currentQuery()[name];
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
      MessagePlugin.success($t('操作成功'));
      return loadData();
    })
    .catch((ex: unknown) => MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败'));
}

function runToolbarItem(item: ToolbarItem) {
  if (item.requiresSelection && !selectedKeys.value.length) {
    MessagePlugin.warning($t('请先选择数据'));
    return;
  }
  const exec = async () => {
    if (item.kind === 'custom') {
      const renderer = getToolbarRenderer(item.renderer);
      if (renderer) return renderer(item);
      if (!item.action) {
        MessagePlugin.info($t('该自定义按钮未注册渲染器'));
        return;
      }
    }
    if (item.kind === 'link') {
      const url = item.url ?? '';
      const query = item.appendQuery ? new URLSearchParams(currentQuery() as never).toString() : '';
      const target = url + (query ? (url.includes('?') ? '&' : '?') + query : '');
      window.open(target, item.target || '_self');
      return;
    }
    if (item.kind === 'upload') {
      pendingAction.value = item;
      actionAccept.value = item.accept ?? '';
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
      MessagePlugin.success($t('操作成功'));
      await loadData();
    } catch (ex) {
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };

  if (item.confirm) {
    openDanger({
      title: item.displayName || item.name,
      message: item.confirm,
      action: exec,
    });
    return;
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
    MessagePlugin.success($t('上传成功'));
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
  if (act === 'Clear') {
    openDanger({
      title: '清空数据表',
      message: '将清空当前实体全部数据，且不可恢复。',
      word: '清空',
      action: run,
    });
    return;
  }
  if (act === 'Restore') {
    openDanger({
      title: '还原备份',
      message: '将用备份覆盖当前实体数据，现有数据会丢失。',
      word: '还原',
      action: run,
    });
    return;
  }
  void run();
}

function onRowDblclick(context: any) {
  if (state.pageSetting?.enableTableDoubleClick === false) return;
  const row = context?.row ?? context;
  if (!row || typeof row !== 'object') return;
  if (canEdit.value) void openEdit(row);
  else void openDetail(row);
}

function statValue(field: DataField): string {
  if (!statData.value) return '';
  const value = rawFieldValue(statData.value, field);
  if (value === null || value === undefined || value === '') return '';
  return formatFieldValue(field, value);
}

function isPkField(field: DataField): boolean {
  return field.primaryKey === true || (field.name ?? '').toLowerCase() === (state.pkField ?? 'id').toLowerCase();
}

function statCellStyle(field: DataField): Record<string, string> {
  const width = resolveColumnWidth(field);
  return width ? { width: `${width}px`, flex: '0 0 auto' } : { flex: '1 1 120px' };
}

// ── AI 助手上下文与填表桥接 ──
let unregisterAiFill: (() => void) | null = null;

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
  registerToolbarRenderer('refresh', () => loadData());
  void loadMeta();
  window.addEventListener('resize', onChartResize);
  window.addEventListener('beforeunload', onBeforeUnload);
});

onBeforeUnmount(() => {
  unregisterAiFill?.();
  resetAiPageContext();
  window.removeEventListener('resize', onChartResize);
  window.removeEventListener('beforeunload', onBeforeUnload);
  if (chartTimer) clearTimeout(chartTimer);
  for (const instance of chartInstances.value) instance?.dispose();
});
</script>

<style scoped>
.dynamic-page {
  padding: 0 4px 16px;
}
.page-skeleton {
  padding: 16px;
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
.batch-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  margin-bottom: 12px;
  background: var(--td-brand-color-light, #f2f3ff);
  border: 1px solid var(--td-brand-color-focus, #d9e1ff);
  border-radius: var(--td-radius-default, 3px);
}
.batch-count {
  font-size: 13px;
  color: var(--td-brand-color);
  font-weight: 600;
}
.chart-card {
  margin-bottom: 16px;
}
.chart-item {
  width: 100%;
  height: 400px;
}
.stat-row {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  overflow-x: auto;
  padding: 8px 12px;
  background: var(--td-bg-color-secondarycontainer);
  border-radius: var(--td-radius-default, 3px);
  margin-top: 8px;
  font-size: 13px;
}
.stat-cell {
  min-width: 0;
  padding: 0 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.stat-total {
  font-weight: 600;
}
.stat-label {
  color: var(--td-text-color-secondary);
}
.stat-value {
  margin-left: 4px;
  font-weight: 600;
}
.stat-op {
  flex: 0 0 150px;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 16px;
}
.form-grid :deep(.t-form__item) {
  min-width: 0;
}
.form-grid :deep(.wide) {
  grid-column: span 3;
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
.detail-image {
  max-width: 240px;
  max-height: 160px;
  border-radius: var(--td-radius-default, 3px);
}
.detail-html {
  max-height: 320px;
  overflow: auto;
  line-height: 1.6;
  word-break: break-word;
}
.detail-json {
  max-height: 320px;
  overflow: auto;
  margin: 0;
  padding: 8px;
  border: 1px solid var(--td-component-stroke, #dcdcdc);
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-bg-color-container-hover, #f3f3f3);
  font-family: Consolas, Monaco, monospace;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
.form-dialog-actions {
  align-items: center;
  justify-content: space-between;
  position: sticky;
  bottom: -16px;
  z-index: 2;
  margin: 16px -24px -16px;
  padding: 12px 24px;
  border-top: 1px solid var(--td-component-stroke);
  background: var(--td-bg-color-container);
}
.form-dialog-actions .required-hint {
  font-size: 12px;
  color: var(--td-error-color);
}
.dialog-actions-buttons {
  display: flex;
  gap: 8px;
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
  border-radius: var(--td-radius-default, 3px);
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
.cell-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
}
.cell-tag {
  display: inline-block;
  padding: 0 6px;
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-bg-color-secondarycontainer);
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 20px;
}
.cell-number {
  font-variant-numeric: tabular-nums;
}
.cell-bool.is-on {
  color: var(--td-success-color);
}
.cell-bool.is-off {
  color: var(--td-text-color-placeholder);
}
.cell-code {
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12px;
}
.cell-virtual-tag {
  margin-left: 4px;
  padding: 0 4px;
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
  font-size: 11px;
  font-style: normal;
}
.cell-progress {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 90px;
}
.cell-progress-bar {
  height: 6px;
  border-radius: 999px;
  background: var(--td-brand-color);
  display: inline-block;
}
.cell-progress-text {
  font-size: 12px;
  color: var(--td-text-color-secondary);
}
:deep(.op-links) {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
:deep(.op-link) {
  color: var(--td-brand-color);
  cursor: pointer;
}
:deep(.op-link:hover) {
  text-decoration: underline;
}
:deep(.op-danger) {
  color: var(--td-error-color);
}
.danger-message {
  margin: 0 0 8px;
  font-size: 13px;
  line-height: 1.6;
}
.danger-details {
  margin: 0 0 12px;
  padding-left: 18px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
  max-height: 160px;
  overflow: auto;
}
.danger-input {
  margin-bottom: 4px;
}
.import-detail {
  margin-top: 12px;
}
.import-errors {
  margin-top: 12px;
}
.import-errors__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.import-errors__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}
.import-tip {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  line-height: 1.5;
}
@media (max-width: 1199px) {
  .form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .form-grid :deep(.wide) {
    grid-column: span 2;
  }
}
@media (max-width: 959px) {
  .form-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .form-grid :deep(.wide) {
    grid-column: span 1;
  }
}
@media (max-width: 767px) {
  .toolbar {
    flex-direction: column;
    align-items: stretch;
  }

  .toolbar :deep(.t-space) {
    flex-wrap: wrap;
  }

  .dynamic-page :deep(.t-table__pagination) {
    flex-wrap: wrap;
    justify-content: flex-start;
    row-gap: 8px;
  }

  .dynamic-page :deep(.t-pagination) {
    flex-wrap: wrap;
    justify-content: flex-start;
    row-gap: 8px;
  }

  .dynamic-page :deep(.t-pagination__jump) {
    display: none;
  }
}
</style>

<style>
/* 新增/编辑弹窗：宽弹窗 + 固定底部操作栏（覆盖 TDesign 默认 480px） */
.cube-form-dialog .t-dialog__position {
  align-items: flex-start;
  padding: 24px 0 !important;
}

.cube-form-dialog .t-dialog {
  width: min(1040px, 92vw);
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
}

.cube-form-dialog .t-dialog__body {
  max-height: calc(100vh - 170px);
  overflow-y: auto;
  padding: 16px 24px;
}

@media (max-width: 1199px) {
  .cube-form-dialog .t-dialog {
    width: min(880px, 94vw);
  }
}

@media (max-width: 959px) {
  .cube-form-dialog .t-dialog__position {
    padding: 0 !important;
  }

  .cube-form-dialog .t-dialog {
    width: 100vw;
    max-width: 100vw;
    height: 100vh;
    max-height: 100vh;
    margin: 0;
    border: 0;
    border-radius: 0;
  }

  .cube-form-dialog .t-dialog__body {
    max-height: none;
    flex: 1 1 auto;
    min-height: 0;
  }

  .form-dialog-actions {
    margin: 12px -16px -12px;
    padding: 12px 16px;
  }
}
</style>
