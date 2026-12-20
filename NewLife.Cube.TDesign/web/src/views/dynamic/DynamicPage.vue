<template>
  <div class="dynamic-page">
    <UserNav />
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
        <!-- 列表页头：左侧菜单名，右侧菜单描述（remark） -->
        <div v-if="pageTitle" class="list-page-header">
          <h1 class="list-page-title">{{ pageTitle }}</h1>
          <span v-if="pageRemark" class="list-page-remark" :title="pageRemark">{{ pageRemark }}</span>
        </div>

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

        <!-- 图表视图：图表按钮仅在 /charts 有数据时出现，避免每个列表多一个空入口 -->
        <t-card v-if="viewMode === 'chart'" class="chart-card">
          <t-alert v-if="chartError" theme="warning" :message="chartError" class="page-alert" data-testid="chart-error" />
          <div v-if="chartList.length">
            <div
              v-for="(_, idx) in chartList"
              :key="idx"
              :ref="(el: any) => setChartRef(el as HTMLElement, idx)"
              class="chart-item"
              :data-testid="`chart-item-${idx}`"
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
            <t-button v-if="chartAvailable" variant="outline" :data-testid="'chart-toggle'" @click="toggleView">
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
            <t-button v-if="canToggleEnable" size="small" variant="outline" @click="confirmBatchEnable(true)">{{ $t('批量启用') }}</t-button>
            <t-button v-if="canToggleEnable" size="small" variant="outline" @click="confirmBatchEnable(false)">{{ $t('批量停用') }}</t-button>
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
        <div class="cube-table-scroll" :class="{ 'cube-audit-table': auditMode }">
          <component :is="'style'" v-if="columnRangeCss">{{ columnRangeCss }}</component>          <t-table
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
            @change="onTableChange"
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

        <!-- 统计行：按列对齐，主键列显示“总计”。审计日志页不显示（按审计场景排版，不做普通 CRUD 汇总） -->
        <div v-if="showFooter && statData && !auditMode" class="stat-row">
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
  clearPageMetaCache,
  EXPORT_FORMATS,
  MaxBatchDelete,
  normalizeChartList,
  PageLogic,
  resolveColumnAlign,
  resolveColumnWidth,
  resolveModelKey,
  shouldDisposeCharts,
  toggleListView,
  type DataField,
  type MenuItem,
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
import UserNav from '@/components/UserNav.vue';
import { registerAiFillTarget } from '@/utils/aiFormBridge';
import { resetAiPageContext, setAiPageContext } from '@/utils/aiContext';
import { renderAiMarkdown } from '@/utils/aiMarkdown';
import { auditColumnKind, isAuditLogPage } from '@/utils/audit';
import { applyUserContextSearch, buildUserContextSearch, isUserContextAllowed } from '@/utils/userNav';
import { chartListHasMap, chartPlaceholder, ensureChinaMap, hasChartData, prepareChartOption } from '@/utils/chart';
import { buildColumnRangeCss, resolveColumnWidthConfig } from '@/utils/columnWidth';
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
import { collectQueryDefaults } from '@/utils/formDefaults';
import { resolveIconComponent } from '@/utils/icons';
import { findMenuForPageHeader, menuRemarkOf, menuTitleOf } from '@/utils/menu';
import { findModelKey, readRowId, resolveRowKeyName } from '@/utils/modelField';
import { applyColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '@/utils/prefs';
import { getCellRenderer, getToolbarRenderer, isSwitchableBoolField, registerToolbarRenderer } from '@/utils/renderers';
import {
  capturePageRequestScope,
  clearPageRequestScope,
  isSamePageRequestScope,
  normalizeTenantId,
  isTenantUserScopePath,
  scopeRequestConfig,
  setPageRequestScope,
  type PageRequestScope,
} from '@/utils/pageScope';
import { sanitizeHtml } from '@/utils/sanitize';
import { buildSearchParams, describeSearchConditions, hasSearchConditions, visibleSearchFields } from '@/utils/search';
import { buildTreeRows, collectTreeKeys, detectTreeField } from '@/utils/tree';

const route = useRoute();
const router = useRouter();
const userStore = useUserStore();
const typePath = computed(() => '/' + ((route.params.type as string[]) || []).join('/'));

/** 页面级租户编号：来自成员入口 /Admin/TenantUser?tenantId={Id}，仅负责透传，权限由服务端判定 */
const tenantId = computed(() => normalizeTenantId(route.query.tenantId));

// 请求序号：切换页面或租户后，丢弃旧请求的迟到响应，避免沿用旧租户数据
let metaRequestId = 0;
let dataRequestId = 0;
let dialogRequestId = 0;
let operationEpoch = 0;

/** 异步操作启动时的作用域快照；确认、回填、导出等均以它为准 */
interface OperationToken {
  scope: PageRequestScope | null;
  epoch: number;
}

function captureOperationToken(): OperationToken {
  return { scope: capturePageRequestScope(), epoch: operationEpoch };
}

/** 当前路由对应的页面作用域；不依赖 watch 已刷新的全局作用域，执行前即可拦住旧租户操作 */
function currentRouteScope(): PageRequestScope {
  const path = typePath.value;
  return { path, query: isTenantUserScopePath(path) ? { tenantId: tenantId.value } : {} };
}

function isRouteScopeCurrent(scope: PageRequestScope | null): boolean {
  return isSamePageRequestScope(scope, currentRouteScope());
}

/** 页面/租户已切换或发生过重置时，旧操作必须作废 */
function isOperationCurrent(token: OperationToken | null): boolean {
  return !!token && token.epoch === operationEpoch && isRouteScopeCurrent(token.scope);
}

/** 操作目标路径固定为启动时页面，避免异步期间路由变化后改投其他页面 */
function operationPath(scope: PageRequestScope | null): string {
  return scope?.path || typePath.value;
}

/** 列表页头：先按当前路径精确匹配菜单，再对嵌套/别名路由做最长前缀兜底；名称与描述均来自 /Cube/MenuTree */
const pageMenu = computed(() => findMenuForPageHeader((userStore.menus ?? []) as MenuItem[], typePath.value));
const pageTitle = computed(() => menuTitleOf(pageMenu.value));
const pageRemark = computed(() => menuRemarkOf(pageMenu.value));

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
  cards: [],
  charts: [],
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
/** 行内开关提交中的主键集合，避免重复点击与重复请求 */
const togglingKeys = ref<(string | number)[]>([]);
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
/** 参与渲染与查询的搜索字段：裸数值列整项剔除（与 SearchBar 口径一致） */
const conditionSearchFields = computed(() => visibleSearchFields(searchFields.value));
const showSearch = computed(() => state.pageSetting?.enableNavbar !== false);
/** 租户成员页 vs 普通实体页：只有成员页排除 TenantId 业务筛选 */
const isTenantMemberPage = computed(() => isTenantUserScopePath(typePath.value));
const hasConditions = computed(() => hasSearchConditions(currentQuery(), { excludeTenant: isTenantMemberPage.value }));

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
/** 是否渲染图表入口：挂载时探测 /charts，无数据不显示按钮（SPA-30r） */
const chartProbed = ref(false);
const chartAvailable = computed(() => chartProbed.value && hasChartData(chartList.value));
/** 地图等图表渲染失败时的占位文案（空串表示无错误） */
const chartError = ref('');

/** 审计日志页（SPA-66r）：按用途排版，结论列醒目、详情列给足宽度 */
const auditMode = computed(() => isAuditLogPage(state.entity?.name, typePath.value));

// ── 权限 / 工具栏可见性 ──
const isReadOnly = computed(() => state.pageSetting?.isReadOnly === true);
const canAdd = computed(() => state.canAdd && !isReadOnly.value);
const canEdit = computed(() => state.canEdit && !isReadOnly.value);
const showAdd = computed(() => canAdd.value && state.pageSetting?.enableAdd !== false);
const showEdit = computed(() => canEdit.value);
const showDelete = computed(() => state.canDelete && !isReadOnly.value);
/** 租户成员页必须带有效路由 tenantId；其他实体页不受影响 */
const tenantScopeReady = computed(() => !isTenantMemberPage.value || tenantId.value != null);
const showExport = computed(() => state.canExport && state.pageSetting?.enableToolbar !== false);
const showImport = computed(() => state.canImport && state.pageSetting?.enableToolbar !== false);
const showFooter = computed(() => state.pageSetting?.enableFooter !== false);
const selectable = computed(() => state.pageSetting?.enableSelect !== false);
const customToolbar = computed(() => state.toolbar ?? []);
const selectedToolbar = computed(() =>
  customToolbar.value.filter((item) => item.requiresSelection || (item.include ?? []).some((key) => key.toLowerCase() === 'keys')),
);
const enableField = computed(() =>
  allListFields.value.find(
    (field) => isSwitchableBoolField(field) && (field.typeName ?? '').toLowerCase() === 'boolean',
  ),
);
/** 行内启用/停用仅在对 Enable 布尔字段有编辑权限时开放（只读页不放开关） */
const canToggleEnable = computed(() => !!enableField.value && canEdit.value);
const exportOptions = EXPORT_FORMATS.map((item) => ({ content: item.label, value: item.key }));
const developOptions = [
  { content: '备份数据', value: 'Backup' },
  { content: '备份并导出', value: 'BackupAndExport' },
  { content: '还原备份', value: 'Restore' },
  { content: '清空数据表', value: 'Clear' },
];
const deleteAllEnabled = computed(() => showDelete.value && tenantScopeReady.value && hasConditions.value);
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

/** 区间列的最小/最大宽度约束（TDesign 无列级 CSS 约束，注入到表格作用域） */
const columnRangeCss = computed(() =>
  buildColumnRangeCss(displayFields.value.map((field) => ({ name: field.name, field }))),
);

const columns = computed(() => {
  const audit = auditMode.value;
  const list: any[] = displayFields.value.map((field) => {
    // 声明 minWidth/maxWidth 的列按区间自适应，未声明的列保持原宽度（SPA-21s）
    const widthConfig = resolveColumnWidthConfig(field, resolveColumnWidth(field));
    const kind = audit ? auditColumnKind(field) : '';
    const classNames = [
      `cube-col-${field.name}`,
      widthConfig.adaptive ? 'cube-col-adaptive' : '',
      kind ? `cube-audit-${kind}` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const column: Record<string, unknown> = {
      colKey: field.name,
      title: field.header || field.displayName || field.name,
      // 区间列不输出固定宽度（交给表格按内容撑开，上限由列样式硬截断）；未声明列保持原宽度
      width: widthConfig.width,
      // 区间列同时给出最小宽度，表头与表体都带范围样式（TDesign 的 className 只落到 td）
      minWidth: widthConfig.adaptive ? field.minWidth : undefined,
      // 区间列省略并悬浮看全文：内容超上限时显示 title
      ellipsis: widthConfig.adaptive ? { showTitle: true } : !isHtmlField(field) && !isMarkdownField(field),
      align: kind === 'conclusion' ? 'center' : resolveColumnAlign(field),
      sortable: true,
      sorter: true,
      fixed: field.fixed,
      // 区间列不允许拖动：拖动会写成固定像素，与自适应语义冲突
      resizable: !widthConfig.adaptive && (widthConfig.declared || widthConfig.fixed),
      cell: (_h: any, { row }: any) => cellRender(field, row),
      className: classNames,
      thClassName: classNames,
    };
    // 审计页：详细信息列（失败原因/操作内容）给足宽度，不参与普通列宽压缩
    if (kind === 'detail') {
      column.ellipsisTitle = true;
      column.align = 'left';
    }
    return column;
  });
  // 多选列必须显式声明，否则 t-table 只有行选择样式而没有勾选框，批量操作无法触达
  if (selectable.value) {
    list.unshift({ colKey: 'row-select', type: 'multiple', width: 50, align: 'center', fixed: 'left' });
  }
  // 审计页：结论列紧跟主键，先看到成败再读细节（SPA-66r）
  if (audit) list.sort(auditColumnOrder(displayFields.value));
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

/**
 * 审计页列序：主键 → 结论列 → 其余 → 详情列 → 时间列，让「成败」先于细节出现。
 *
 * @param fields 展示字段
 * @returns 比较函数
 */
function auditColumnOrder(fields: DataField[]) {
  const weight = (field: DataField | undefined): number => {
    if (!field) return 2;
    const kind = auditColumnKind(field);
    if (kind === 'conclusion') return 1;
    if (kind === 'detail') return 3;
    if (isPkField(field)) return 0;
    return 2;
  };
  const rank = new Map(fields.map((field, index) => [field.name, index]));
  return (a: any, b: any) => {
    const fa = fields.find((field) => field.name === a.colKey);
    const fb = fields.find((field) => field.name === b.colKey);
    const wa = weight(fa);
    const wb = weight(fb);
    if (wa !== wb) return wa - wb;
    return (rank.get(a.colKey) ?? 0) - (rank.get(b.colKey) ?? 0);
  };
}

/** 操作列：详情 / 编辑 / 删除（软删除行显示恢复） */function operationCell(row: Record<string, unknown>) {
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
    const rendered = renderer(field, { row: record, value, boolSwitch: resolveBoolSwitch(field, record) });
    if (rendered !== null && rendered !== undefined) return rendered;
  }

  const text = formatFieldValue(field, value);
  const color = cellColorOf(field);
  const extraClass = cellClassOf(field);
  return h('span', { class: extraClass || undefined, style: color ? { color } : undefined }, text);
}

// ── 行内启用 / 停用 ──
/** 仅当字段是 Enable、行是真实实体数据且可编辑时，交给开关渲染器；否则返回 undefined 走原展示 */
function resolveBoolSwitch(field: DataField, record: Record<string, unknown>) {
  if (!isSwitchableBoolField(field) || !enableField.value) return undefined;
  const id = readRowId(record);
  if (id == null) return undefined;
  return {
    disabled: !canToggleEnable.value,
    loading: togglingKeys.value.includes(id),
    onChange: (next: boolean) => void toggleEnable(record, next),
  };
}

/** 行内切换启用状态：只提交主键与 Enable 两个字段，成功后刷新列表 */
async function toggleEnable(row: Record<string, unknown>, next: boolean) {
  const field = enableField.value;
  const id = readRowId(row);
  if (!field || id == null) return;
  if (!canToggleEnable.value) {
    MessagePlugin.warning($t('当前账号没有修改权限'));
    return;
  }
  if (togglingKeys.value.includes(id)) return;
  if (!ensureTenantScopeForAction()) return;

  const token = captureOperationToken();
  const path = operationPath(token.scope);
  const pkField = resolveRowKeyName([row]) || state.pkField;
  const valueField = field.mapField || field.name;
  togglingKeys.value = [...togglingKeys.value, id];
  try {
    await api.client.request(
      scopeRequestConfig(
        { url: `${path}/${encodeURIComponent(String(id))}`, method: 'put', data: { [pkField]: id, [valueField]: next } },
        token.scope,
      ),
    );
    if (!isOperationCurrent(token)) return;
    MessagePlugin.success($t(next ? '启用成功' : '停用成功'));
    await loadData();
  } catch (ex) {
    if (!isOperationCurrent(token)) return;
    MessagePlugin.error(ex instanceof Error ? ex.message : $t(next ? '启用失败' : '停用失败'));
  } finally {
    togglingKeys.value = togglingKeys.value.filter((key) => key !== id);
  }
}

// ── 数据加载 ──
async function loadMeta() {
  const requestId = ++metaRequestId;
  const scope = capturePageRequestScope();
  const path = typePath.value;
  initializing.value = true;
  metaError.value = '';
  configMode.value = false;
  try {
    const page = await api.page.getPage(path);
    if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;
    const meta = (page.data ?? {}) as Record<string, any>;
    const rawAdd = meta.addForm ?? meta.fields?.form?.addForm;
    const rawEdit = meta.editForm ?? meta.fields?.form?.editForm;
    const isConfig = !Array.isArray(meta.list) && !!(rawEdit?.length || rawAdd?.length);

    if (isConfig) {
      configMode.value = true;
      configFields.value = rawEdit?.length ? rawEdit : (rawAdd ?? []);
      configTitle.value = meta.entity?.displayName || meta.entity?.name || '系统配置';
      const perms = userStore.getMenuPermission(path);
      const isSystem = !!(userStore.userInfo as { isSystemAdmin?: boolean } | null)?.isSystemAdmin;
      state.canEdit = isSystem || Object.keys(perms).length === 0 || '4' in perms;
      setAiPageContext({ page: 'form', mode: 'edit', id: 0, query: {} });
      await loadConfigData();
      if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;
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
    if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;

    await logic.loadFields(path);
    if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;
    // 用户上下文关联列表：把 URL 的 userId / channel 带入初始搜索条件（刷新后也保持过滤）
    applyUserContextQuery();
    installColumnPrefs();
    await loadChartData(requestId);
    if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;
    await loadData();
  } catch (ex) {
    if (requestId !== metaRequestId || !isRouteScopeCurrent(scope)) return;
    metaError.value = ex instanceof Error ? `页面元数据加载失败：${ex.message}` : '页面元数据加载失败，当前皮肤可能暂不支持该页面';
  } finally {
    if (requestId === metaRequestId && isRouteScopeCurrent(scope)) initializing.value = false;
    // 旧元数据请求可能在新请求之后回填共享缓存，过期时清掉该页面缓存，避免下次误用旧租户元数据
    else clearPageMetaCache(path);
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

/** 从接口错误中取出可展示的消息：优先业务 ApiError，其次后端响应体 message */
function describeRequestError(ex: any): string {
  if (ex instanceof ApiError) return ex.message;
  const serverMessage = ex?.response?.data?.message;
  if (typeof serverMessage === 'string' && serverMessage.trim()) return serverMessage;
  return ex?.message || '数据加载失败';
}

async function loadData() {
  const requestId = ++dataRequestId;
  const scope = capturePageRequestScope();
  loading.value = true;
  dataError.value = '';
  selectedKeys.value = [];
  try {
    logic.setPagination(pagination.current, pagination.pageSize);
    await logic.loadData(typePath.value, queryParams());
    if (requestId !== dataRequestId || !isRouteScopeCurrent(scope)) return;
    tableData.value = treeField.value
      ? buildTreeRows(state.tableData, state.pkField, treeField.value)
      : [...state.tableData];
    statData.value = (state.statData as Record<string, unknown> | null) ?? null;
    pagination.total = state.pagination.totalCount;
    expandedTreeNodes.value = treeField.value ? collectTreeKeys(tableData.value, state.pkField) : [];
  } catch (ex: any) {
    if (requestId !== dataRequestId || !isRouteScopeCurrent(scope)) return;
    tableData.value = [];
    statData.value = null;
    const status = ex?.response?.status;
    dataError.value = status === 403 ? '没有查看权限' : describeRequestError(ex);
  } finally {
    if (requestId === dataRequestId && isRouteScopeCurrent(scope)) {
      loading.value = false;
      setAiPageContext({ query: currentQuery() });
    }
  }
}

async function loadChartData(requestId = metaRequestId) {
  const scope = capturePageRequestScope();
  try {
    const list = await logic.loadChart(typePath.value);
    if (requestId === metaRequestId && isRouteScopeCurrent(scope)) {
      chartList.value = normalizeChartList(list);
      chartProbed.value = true;
    }
  } catch {
    if (requestId === metaRequestId && isRouteScopeCurrent(scope)) {
      chartList.value = [];
      chartProbed.value = true;
    }
  }
  // 探测后不存在图表数据时，确保视图退回表格，避免停留在空图表视图
  if (chartProbed.value && !hasChartData(chartList.value) && viewMode.value === 'chart') viewMode.value = 'table';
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

/** TDesign 表格排序载荷为 { sorter: { sortBy, descending } }；分页载荷只有 { pagination }，不能当作取消排序 */
function onTableChange(context: { sorter?: { sortBy?: string; descending?: boolean } | Array<{ sortBy?: string; descending?: boolean }> }) {
  if (!context || !Object.prototype.hasOwnProperty.call(context, 'sorter')) return;
  const sorter = Array.isArray(context.sorter) ? context.sorter[0] : context.sorter;
  const form = searchForm as Record<string, unknown>;
  const hadSort = typeof form.sort === 'string' && !!form.sort;
  if (!sorter?.sortBy) {
    delete form.sort;
    delete form.desc;
    if (hadSort) {
      pagination.current = 1;
      void loadData();
    }
    return;
  }
  form.sort = sorter.sortBy;
  form.desc = sorter.descending === true;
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
  const item = chartList.value[idx];
  chartTimer = setTimeout(() => {
    if (chartInstances.value[idx]) chartInstances.value[idx].dispose();
    const instance = markRaw(echarts.init(el)) as any;
    chartInstances.value[idx] = instance;
    chartError.value = '';
    // 地图系列：注册仓库内自带的离线 GeoJSON，再渲染（不依赖任何在线地图服务）
    if (chartListHasMap([item])) {
      ensureChinaMap((name, geo) => echarts.registerMap(name, geo as any))
        .then(() => {
          if (!instance.isDisposed()) instance.setOption(prepareChartOption(item) as any);
        })
        .catch(() => {
          // 注册失败不能白屏：给出业务提示占位
          chartError.value = $t('地图加载失败，暂时无法渲染地图图表');
          if (!instance.isDisposed()) instance.setOption(chartPlaceholder(chartError.value) as any);
        });
    } else {
      instance.setOption(prepareChartOption(item) as any);
    }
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
  token: null as OperationToken | null,
  action: null as null | ((token: OperationToken) => Promise<void> | void),
});

/** 关闭并作废当前危险操作，禁止切租户后继续执行旧确认 */
function closeDanger() {
  danger.visible = false;
  danger.loading = false;
  danger.token = null;
  danger.action = null;
}

/** 没有有效路由 tenantId 时，租户成员页拒绝危险/写入操作 */
function ensureTenantScopeForAction(): boolean {
  if (tenantScopeReady.value) return true;
  MessagePlugin.warning($t('缺少有效租户编号，操作已取消'));
  return false;
}

function openDanger(options: {
  title: string;
  message: string;
  details?: string[];
  word?: string;
  action: (token: OperationToken) => Promise<void> | void;
}) {
  if (!ensureTenantScopeForAction()) return;
  danger.visible = true;
  danger.title = options.title;
  danger.message = options.message;
  danger.details = options.details ?? [];
  danger.word = options.word ?? '';
  danger.input = '';
  danger.loading = false;
  danger.token = captureOperationToken();
  danger.action = options.action;
}

async function confirmDanger() {
  if (danger.word && danger.input.trim() !== danger.word) return;
  const token = danger.token;
  if (!isOperationCurrent(token)) {
    closeDanger();
    MessagePlugin.warning($t('页面或租户已切换，操作已取消'));
    return;
  }
  danger.loading = true;
  try {
    await danger.action?.(token!);
    // 旧确认执行期间可能已切租户并打开新确认；只允许它更新自己那一份状态
    if (danger.token === token) danger.visible = false;
  } finally {
    if (danger.token === token) {
      danger.loading = false;
      danger.action = null;
      danger.token = null;
    }
  }
}

function confirmDelete(row: Record<string, unknown>) {
  const id = readRowId(row);
  if (id == null) return;
  const label = String(rawFieldValue(row, allListFields.value[0] ?? { name: state.pkField }) ?? id);
  openDanger({
    title: '删除确认',
    message: `确认删除「${label}」？`,
    action: async (token) => {
      await handleDelete(row, token);
    },
  });
}

function confirmBatchDelete() {
  const keys = [...selectedKeys.value];
  if (!keys.length) return;
  openDanger({
    title: '批量删除',
    message: `将删除选中的 ${keys.length} 条数据，操作不可撤销。`,
    word: '删除',
    action: async (token) => {
      await handleBatchDelete(token, keys);
    },
  });
}

function confirmDeleteAll() {
  if (!ensureTenantScopeForAction()) return;
  const params = currentQuery();
  const filterOptions = { excludeTenant: isTenantMemberPage.value };
  if (!hasSearchConditions(params, filterOptions)) {
    MessagePlugin.warning($t('请先设置查询条件'));
    return;
  }
  const path = typePath.value;
  const details = describeSearchConditions(searchFields.value, searchForm, filterOptions);
  openDanger({
    title: '按条件删除全部',
    message: '将删除当前查询条件匹配的全部数据，操作不可撤销。',
    details,
    word: '删除全部',
    action: async (token) => {
      try {
        await api.client.request(scopeRequestConfig({ url: path, method: 'delete', params }, token.scope));
        if (!isOperationCurrent(token)) return;
        MessagePlugin.success($t('已按条件删除'));
        await loadData();
      } catch (ex) {
        if (!isOperationCurrent(token)) return;
        MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
      }
    },
  });
}

function confirmBatchEnable(enable: boolean) {
  const keys = [...selectedKeys.value];
  const field = enableField.value;
  if (!keys.length || !field) return;
  const path = typePath.value;
  const action = enable ? 'enableSelect' : 'disableSelect';
  const name = String(field.displayName || field.name || '');
  openDanger({
    title: enable ? '批量启用' : '批量停用',
    message: `将${enable ? '启用' : '停用'}选中的 ${keys.length} 条数据（${name}）。`,
    action: async (token) => {
      try {
        const res = await api.client.request(
          scopeRequestConfig(
            { url: `${path}/${action}`, method: 'POST', data: { keys: keys.join(','), [state.pkField]: keys.join(',') } },
            token.scope,
          ),
        );
        if (!isOperationCurrent(token)) return;
        const message = (res as { data?: { message?: string } } | undefined)?.data?.message;
        MessagePlugin.success(message || $t(enable ? '批量启用成功' : '批量停用成功'));
        selectedKeys.value = [];
        await loadData();
      } catch (ex) {
        if (!isOperationCurrent(token)) return;
        MessagePlugin.error(ex instanceof Error ? ex.message : $t(enable ? '批量启用失败' : '批量停用失败'));
      }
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
  // 新增表单查询参数预填（SPA-63r）：从租户列表「成员管理」等入口带 tenantId 进入时自动回填
  const defaults = collectQueryDefaults(formFields.value, route.query as Record<string, unknown>, false);
  for (const [name, value] of Object.entries(defaults)) {
    const field = formFields.value.find((item) => item.name === name);
    formData[field ? formKeyOf(field, formData) : name] = field ? toFormValue(field, value) : value;
  }
  formVisible.value = true;
  setAiPageContext({ page: 'form', mode: 'add', id: 0, query: currentQuery() });
}

async function openEdit(row: Record<string, unknown>) {
  const requestId = ++dialogRequestId;
  const token = captureOperationToken();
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
      // 切换页面/租户或关闭弹窗后，迟到的详情不得回填旧表单
      if (requestId !== dialogRequestId || !isOperationCurrent(token) || !formVisible.value) return;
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
  if (!ensureTenantScopeForAction()) return false;
  const token = captureOperationToken();
  const editing = isEdit.value;
  const path = operationPath(token.scope);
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
    if (!isOperationCurrent(token)) {
      formVisible.value = false;
      MessagePlugin.warning($t('页面或租户已切换，操作已取消'));
      return false;
    }
    const data = buildSubmitData(formFields.value, formData, state.pkField, editing);
    if (editing) {
      const id = readRowId(data);
      if (id == null) throw new Error('缺少主键，无法更新');
      await api.client.request(
        scopeRequestConfig({ url: `${path}/${encodeURIComponent(String(id))}`, method: 'put', data }, token.scope),
      );
    } else {
      await api.client.request(scopeRequestConfig({ url: path, method: 'post', data }, token.scope));
    }
    // 请求已发出后切换租户时，不再提示成功或刷新新租户列表
    if (!isOperationCurrent(token)) return true;
    MessagePlugin.success(editing ? '编辑成功' : '新增成功');
    formVisible.value = false;
    markFormClean();
    await loadData();
    return true;
  } catch (ex) {
    if (!isOperationCurrent(token)) return false;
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
  const requestId = ++dialogRequestId;
  const token = captureOperationToken();
  Object.keys(detailData).forEach((key) => delete detailData[key]);
  Object.assign(detailData, row);
  detailVisible.value = true;
  const id = readRowId(row);
  setAiPageContext({ page: 'detail', mode: 'edit', id: id ?? 0, query: currentQuery() });
  if (id == null) return;
  try {
    const detail = await logic.getDetail<Record<string, unknown>>(typePath.value, id);
    // 切换页面/租户或关闭弹窗后，迟到的详情不得回填旧弹窗
    if (requestId !== dialogRequestId || !isOperationCurrent(token) || !detailVisible.value) return;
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

async function handleDelete(row: Record<string, unknown>, token: OperationToken) {
  const id = readRowId(row);
  if (id == null) return;
  const path = operationPath(token.scope);
  try {
    await api.client.request(
      scopeRequestConfig({ url: `${path}/${encodeURIComponent(String(id))}`, method: 'delete' }, token.scope),
    );
    if (!isOperationCurrent(token)) return;
    MessagePlugin.success($t('删除成功'));
    await loadData();
  } catch (ex) {
    if (!isOperationCurrent(token)) return;
    MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
  }
}

async function handleRestore(row: Record<string, unknown>, scope: PageRequestScope | null = capturePageRequestScope()) {
  if (!ensureTenantScopeForAction()) return;
  const id = readRowId(row);
  if (id == null) return;
  const path = operationPath(scope);
  try {
    await api.client.request(
      scopeRequestConfig(
        { url: `${path}/${encodeURIComponent(String(id))}`, method: 'delete', params: { restore: true } },
        scope,
      ),
    );
    if (!isRouteScopeCurrent(scope)) return;
    MessagePlugin.success($t('恢复成功'));
    await loadData();
  } catch (ex) {
    if (!isRouteScopeCurrent(scope)) return;
    MessagePlugin.error(ex instanceof Error ? ex.message : '恢复失败');
  }
}

async function handleBatchDelete(token: OperationToken, keys: (string | number)[] = selectedKeys.value) {
  if (!keys.length) return;
  const path = operationPath(token.scope);
  try {
    for (let i = 0; i < keys.length; i += MaxBatchDelete) {
      // A→B→A 后租户相同但 epoch 已变，必须停止剩余请求
      if (!isOperationCurrent(token)) return;
      const ids = keys.slice(i, i + MaxBatchDelete).join(',');
      await api.client.request(scopeRequestConfig({ url: path, method: 'delete', params: { ids } }, token.scope));
    }
    if (!isOperationCurrent(token)) return;
    MessagePlugin.success($t('批量删除成功'));
    selectedKeys.value = [];
    await loadData();
  } catch (ex) {
    if (!isOperationCurrent(token)) return;
    MessagePlugin.error(ex instanceof Error ? ex.message : '批量删除失败');
  }
}

// ── 导出 / 导入 ──
const EXPORT_EXT: Record<string, string> = { Excel: 'xlsx', Csv: 'csv', Json: 'json', Xml: 'xml', Zip: 'zip' };

async function handleExport(format: string) {
  if (!format) return;
  const token = captureOperationToken();
  if (!isOperationCurrent(token)) {
    MessagePlugin.warning($t('页面或租户已切换，导出已取消'));
    return;
  }
  const params: Record<string, unknown> = { format, ...queryParams() };
  const path = operationPath(token.scope);
  try {
    MessagePlugin.info($t('正在生成导出文件...'));
    const response = await api.client.request(
      scopeRequestConfig(
        {
          url: `${path}/export`,
          method: 'GET',
          params,
          responseType: 'blob',
        },
        token.scope,
      ),
    );
    if (!isOperationCurrent(token)) {
      MessagePlugin.warning($t('页面或租户已切换，导出已取消'));
      return;
    }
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
let pendingImportToken: OperationToken | null = null;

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
  pendingImportToken = captureOperationToken();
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
  const token = pendingImportToken;
  pendingImportToken = null;
  if (!file) return;
  if (!isOperationCurrent(token)) {
    MessagePlugin.warning($t('页面或租户已切换，导入已取消'));
    return;
  }
  if (!ensureTenantScopeForAction()) return;
  const path = operationPath(token!.scope);
  try {
    const form = new FormData();
    form.append('file', file);
    const response = await api.client.request(
      scopeRequestConfig(
        {
          url: `${path}/import`,
          method: 'post',
          headers: { 'Content-Type': 'multipart/form-data' },
          data: form,
        },
        token!.scope,
      ),
    );
    if (!isOperationCurrent(token)) return;
    const res = (response as unknown as { data?: { message?: string; data?: unknown } }).data ?? {};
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
    if (!isOperationCurrent(token)) return;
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

/** 用户上下文关联列表：把 URL 的 userId / channel 写入搜索条件，刷新后仍保持过滤。 */
function applyUserContextQuery() {
  if (
    !isUserContextAllowed({
      query: route.query as Record<string, unknown>,
      currentUserId: Number(userStore.userInfo?.id) || 0,
      isSystemAdmin: userStore.userInfo?.isSystemAdmin === true,
    })
  ) {
    return;
  }
  applyUserContextSearch(typePath.value, route.query as Record<string, unknown>, searchFields.value, searchForm);
}

/** 只需搜索条件：排序不参与“是否有条件”的判断，避免仅排序就允许删除全部 */
function currentQuery(): Record<string, unknown> {
  return buildSearchParams(conditionSearchFields.value, searchForm);
}

/** 列表与导出请求参数：搜索条件 + 当前排序 */
function queryParams(): Record<string, unknown> {
  // 与 SearchBar 渲染保持一致：裸数值列不显示也不参与查询，避免历史残留值继续过滤
  const params = buildSearchParams(conditionSearchFields.value, searchForm);
  const sort = (searchForm as Record<string, unknown>).sort;
  if (typeof sort === 'string' && sort) {
    params.sort = sort;
    params.desc = (searchForm as Record<string, unknown>).desc === true;
  }
  return params;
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
  if (!ensureTenantScopeForAction()) return Promise.resolve();
  const token = captureOperationToken();
  if (!isOperationCurrent(token)) return Promise.resolve();
  const id = readRowId(record);
  const action = field.dataAction ?? '';
  if (!action) return Promise.resolve();
  const params = id == null ? {} : { id };
  const path = operationPath(token.scope);
  return api.client
    .request(scopeRequestConfig({ url: `${path}/${action}`, method: 'POST', params }, token.scope))
    .then(() => {
      if (!isOperationCurrent(token)) return;
      MessagePlugin.success($t('操作成功'));
      return loadData();
    })
    .catch((ex: unknown) => {
      if (!isOperationCurrent(token)) return;
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    });
}

function runToolbarItem(item: ToolbarItem) {
  if (!ensureTenantScopeForAction()) return;
  if (item.requiresSelection && !selectedKeys.value.length) {
    MessagePlugin.warning($t('请先选择数据'));
    return;
  }
  const token = captureOperationToken();
  const exec = async (opToken: OperationToken = token) => {
    if (!isOperationCurrent(opToken)) {
      MessagePlugin.warning($t('页面或租户已切换，操作已取消'));
      return;
    }
    const scope = opToken.scope;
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
      pendingActionToken = opToken;
      actionAccept.value = item.accept ?? '';
      actionInput.value?.click();
      return;
    }
    const params = withSelectedParams(item);
    const method = (item.method || 'GET').toUpperCase();
    const path = operationPath(scope);
    try {
      await api.client.request(
        scopeRequestConfig(
          {
            url: `${path}/${item.action}`,
            method,
            params: method === 'GET' ? params : undefined,
            data: method === 'GET' ? undefined : params,
          },
          scope,
        ),
      );
      if (!isOperationCurrent(opToken)) return;
      MessagePlugin.success($t('操作成功'));
      await loadData();
    } catch (ex) {
      if (!isOperationCurrent(opToken)) return;
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };

  if (item.confirm) {
    openDanger({
      title: item.displayName || item.name,
      message: item.confirm,
      action: (opToken) => exec(opToken),
    });
    return;
  }
  void exec(token);
}
const pendingAction = ref<ToolbarItem | null>(null);
let pendingActionToken: OperationToken | null = null;

async function onActionFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  const item = pendingAction.value;
  const token = pendingActionToken;
  pendingAction.value = null;
  pendingActionToken = null;
  if (!file || !item) return;
  if (!isOperationCurrent(token)) {
    MessagePlugin.warning($t('页面或租户已切换，上传已取消'));
    return;
  }
  if (!ensureTenantScopeForAction()) return;
  const path = operationPath(token!.scope);
  const form = new FormData();
  form.append('file', file);
  try {
    await api.client.request(
      scopeRequestConfig(
        {
          url: `${path}/${item.action}`,
          method: 'POST',
          data: form,
          headers: { 'Content-Type': 'multipart/form-data' },
        },
        token!.scope,
      ),
    );
    if (!isOperationCurrent(token)) return;
    MessagePlugin.success($t('上传成功'));
    await loadData();
  } catch (ex) {
    if (!isOperationCurrent(token)) return;
    MessagePlugin.error(ex instanceof Error ? ex.message : '上传失败');
  }
}

// ── 高级（开发模式 + 系统管理员） ──
function handleDevelop(data: { value?: string | number }) {
  if (!ensureTenantScopeForAction()) return;
  const act = String(data.value ?? '');
  if (!act) return;
  const token = captureOperationToken();
  const run = async (opToken: OperationToken = token) => {
    if (!isOperationCurrent(opToken)) {
      MessagePlugin.warning($t('页面或租户已切换，操作已取消'));
      return;
    }
    const scope = opToken.scope;
    const path = operationPath(scope);
    try {
      const res = await api.client.request(
        scopeRequestConfig({ url: `${path}/Develop`, method: 'GET', params: { act } }, scope),
      );
      if (!isOperationCurrent(opToken)) return;
      MessagePlugin.success((res.data as { message?: string })?.message || '操作成功');
      if (act !== 'Backup') await loadData();
    } catch (ex) {
      if (!isOperationCurrent(opToken)) return;
      MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
    }
  };
  if (act === 'Clear') {
    openDanger({
      title: '清空数据表',
      message: '将清空当前实体全部数据，且不可恢复。',
      word: '清空',
      action: (opToken) => run(opToken),
    });
    return;
  }
  if (act === 'Restore') {
    openDanger({
      title: '还原备份',
      message: '将用备份覆盖当前实体数据，现有数据会丢失。',
      word: '还原',
      action: (opToken) => run(opToken),
    });
    return;
  }
  void run(token);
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

/** 切换页面或租户时清空旧页面状态，关闭并作废确认/弹窗，让在途请求与旧操作全部失效 */
function resetPageState() {
  operationEpoch++;
  metaRequestId++;
  dataRequestId++;
  dialogRequestId++;
  closeDanger();
  formVisible.value = false;
  formLoading.value = false;
  formDirty.value = false;
  clearForm();
  detailVisible.value = false;
  Object.keys(detailData).forEach((key) => delete detailData[key]);
  importResult.visible = false;
  pendingAction.value = null;
  pendingActionToken = null;
  pendingImportToken = null;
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
}

/** 把当前路径与租户写入请求作用域；tenantId 只透传，权限仍由服务端判断 */
function syncRequestScope() {
  const path = typePath.value;
  setPageRequestScope(path, { tenantId: isTenantUserScopePath(path) ? tenantId.value : undefined });
}

// 同一用户关联列表仅切换 ?userId / channel 时（例如目标用户从 A 改到 B），重新应用过滤并刷新
watch(
  [
    () => typePath.value,
    () => JSON.stringify(buildUserContextSearch(typePath.value, route.query as Record<string, unknown>)),
  ],
  ([path, nextKey], [oldPath, prevKey]) => {
    if (path !== oldPath || nextKey === prevKey || !state.searchFields.length) return;
    applyUserContextQuery();
    pagination.current = 1;
    void loadData();
  },
);

// ── 生命周期 ──
watch(
  () => [typePath.value, tenantId.value] as const,
  ([path], [oldPath]) => {
    // 普通实体页的 URL tenantId 不参与请求作用域；同路由仅 query 变化时保留已填筛选与页面状态
    if (path === oldPath && !isTenantUserScopePath(path)) {
      syncRequestScope();
      return;
    }
    resetPageState();
    // 元数据缓存不按租户隔离；切租户时必须丢弃旧缓存/旧在途请求，重新按新作用域加载
    clearPageMetaCache(typePath.value);
    syncRequestScope();
    void loadMeta();
  },
);

onMounted(() => {
  unregisterAiFill = registerAiFillTarget(applyAiValues);
  registerToolbarRenderer('refresh', () => loadData());
  syncRequestScope();
  void loadMeta();
  window.addEventListener('resize', onChartResize);
  window.addEventListener('beforeunload', onBeforeUnload);
});

onBeforeUnmount(() => {
  clearPageRequestScope(typePath.value);
  operationEpoch++;
  dataRequestId++;
  metaRequestId++;
  dialogRequestId++;
  closeDanger();
  pendingActionToken = null;
  pendingImportToken = null;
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
.list-page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  min-width: 0;
  padding: 0 0 12px;
}
.list-page-title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--td-text-color-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.list-page-remark {
  flex: 0 1 auto;
  max-width: 60%;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  line-height: 1.4;
  color: var(--td-text-color-secondary);
}
@media (max-width: 640px) {
  .list-page-header {
    gap: 8px;
  }
  .list-page-remark {
    max-width: 55%;
  }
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

/* 声明 minWidth / maxWidth 的列：不设固定宽度，按 min/max 约束自适应（SPA-21s）。
   具体 min-width / max-width 由列样式表按字段注入；这里给出上限时的省略与不换行。 */
.cube-table-scroll :deep(.cube-col-adaptive) {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 审计日志页（SPA-66r）：结论列居中、醒目；详情列放宽并允许换行阅读 */
.cube-audit-table :deep(.cube-audit-conclusion) {
  font-weight: 600;
}
.cube-audit-table :deep(.cube-audit-conclusion .t-tag) {
  min-width: 56px;
  justify-content: center;
}
.cube-audit-table :deep(.cube-audit-detail) {
  white-space: normal;
  word-break: break-word;
  line-height: 1.6;
  /* 详情列恒为区间列（后端给 MinWidth/MaxWidth）：覆盖 .cube-col-adaptive 的单行省略，允许换行阅读 */
  max-width: none !important;
  overflow: visible !important;
  text-overflow: clip !important;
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
