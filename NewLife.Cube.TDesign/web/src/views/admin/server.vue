<!--
  服务器信息（SPA-65）：系统、主机、操作系统、处理器、内存、时间一屏概览；
  服务器变量、会话、进程模块、程序集点按钮开弹层查看。字段名统一由前端词表翻译，
  后端只下发原始值；不在本页提供独立系统诊断、内存回收或重启入口。
-->
<template>
  <div class="server-page">
    <div class="page-head">
      <h2>{{ $t('服务器信息') }}</h2>
      <t-space>
        <t-tag v-if="model" variant="light">{{ $t('缓存条目') }} {{ model.cacheCount }}</t-tag>
        <t-button variant="outline" :loading="loading" @click="load">{{ $t('刷新') }}</t-button>
      </t-space>
    </div>

    <t-alert v-if="denied" theme="warning" :message="$t('没有权限查看服务器信息')" />
    <t-alert v-else-if="error" theme="error" :message="error" />

    <t-loading :loading="loading" size="small" style="width: 100%">
      <template v-if="model">
        <div class="server-grid">
          <t-card v-for="group in overviewGroups" :key="group.key" :title="$t(group.title)" :bordered="true" class="server-group">
            <dl class="server-facts">
              <template v-for="fact in group.facts" :key="fact.label">
                <dt>{{ $t(fact.label) }}</dt>
                <dd :title="fact.title || undefined">{{ fact.value || '-' }}</dd>
              </template>
            </dl>
          </t-card>
        </div>

        <div class="server-actions">
          <t-button v-for="action in detailActions" :key="action.key" variant="outline" @click="openDetail(action)">
            {{ $t(action.label) }}
            <span class="server-actions-count">{{ action.count }}</span>
          </t-button>
        </div>
      </template>
    </t-loading>

    <t-dialog
      v-model:visible="detailVisible"
      :header="activeDetail ? $t(activeDetail.label) : ''"
      width="900px"
      :footer="false"
    >
      <t-empty v-if="!activeDetail?.rows.length" :description="$t('暂无数据')" />
      <t-table
        v-else
        :data="activeDetail.rows"
        :columns="activeDetail.columns"
        size="small"
        bordered
        max-height="60vh"
      />
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '@/api';
import { translate as $t } from '@/utils/i18n';

interface NamedValue {
  name: string;
  value: string;
}

interface ServerPageModel {
  system: Record<string, string>;
  headers: NamedValue[];
  requestInfo: NamedValue[];
  modules: Record<string, string>[];
  assemblies: Record<string, string>[];
  sessions: NamedValue[];
  cacheCount: number;
}

interface Fact {
  label: string;
  value: string;
  title?: string;
}

interface FactGroup {
  key: string;
  title: string;
  facts: Fact[];
}

interface DetailAction {
  key: string;
  label: string;
  count: number;
  columns: Array<{ colKey: string; title: string; minWidth?: number; ellipsis?: boolean }>;
  rows: Record<string, string>[];
}

const loading = ref(false);
const error = ref('');
const denied = ref(false);
const model = ref<ServerPageModel | null>(null);
const detailVisible = ref(false);
const activeDetail = ref<DetailAction | null>(null);

/** 读取响应体：统一解包 { code, message, data }，非 0 业务码抛出消息 */
async function getData<T>(url: string): Promise<T> {
  const response = (await api.client.request({ url, method: 'GET' })) as unknown as {
    data?: { code?: number; message?: string; data?: T };
  };
  const body = response?.data;
  if (body?.code && body.code !== 0) throw new Error(body.message || `HTTP ${body.code}`);
  return body?.data as T;
}

function asRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {};
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = item == null ? '' : String(item);
  }
  return out;
}

function asRows(value: unknown): NamedValue[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const row = (item ?? {}) as { name?: unknown; value?: unknown; Name?: unknown; Value?: unknown };
    return {
      name: String(row.name ?? row.Name ?? ''),
      value: row.value == null ? String(row.Value ?? '') : String(row.value),
    };
  });
}

function asObjects(value: unknown): Record<string, string>[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asRecord(item));
}

function httpStatusOf(ex: unknown): number | undefined {
  const anyError = ex as { status?: number; code?: number; response?: { status?: number; data?: { code?: number } } } | null;
  const status = anyError?.response?.status ?? anyError?.status;
  if (typeof status === 'number') return status;
  const code = anyError?.response?.data?.code ?? anyError?.code;
  return typeof code === 'number' ? code : undefined;
}

function formatMegabytes(value: unknown): string {
  const n = Number(value ?? 0);
  return `${Number.isFinite(n) ? n.toLocaleString() : 0} MB`;
}

function formatPercent(value: unknown): string {
  const rate = Number(value ?? 0);
  return Number.isFinite(rate) ? `${(rate * 100).toFixed(1)}%` : '';
}

const overviewGroups = computed<FactGroup[]>(() => {
  const system = model.value?.system ?? {};
  return [
    {
      key: 'system',
      title: '系统信息',
      facts: [
        { label: '系统', value: system.system ?? '', title: system.system },
        { label: '路径', value: system.path ?? '', title: system.path },
        { label: '应用程序', value: system.application ?? '' },
        { label: '版本', value: system.version ?? '' },
        { label: '.NET 版本', value: system.runtimeVersion ?? '' },
      ],
    },
    {
      key: 'host',
      title: '主机',
      facts: [
        { label: '主机', value: system.host ?? '' },
        { label: '本地', value: system.local ?? '' },
        { label: '远程', value: system.remote ?? '' },
        { label: '机器用户', value: system.machineUser ?? '' },
      ],
    },
    {
      key: 'os',
      title: '操作系统',
      facts: [
        { label: '操作系统', value: system.os ?? '' },
        { label: '操作系统版本', value: system.osVersion ?? '' },
        { label: '机器产品', value: system.machineProduct ?? '' },
        { label: '机器标识', value: system.machineId ?? '' },
      ],
    },
    {
      key: 'cpu',
      title: '处理器',
      facts: [
        { label: '处理器', value: system.processor ?? '' },
        { label: '处理器数量', value: system.processorCount ?? '' },
        { label: 'CPU 使用率', value: formatPercent(system.cpuRate) },
        { label: '温度', value: Number(system.temperature ?? 0) > 0 ? `${system.temperature} ℃` : '-' },
      ],
    },
    {
      key: 'memory',
      title: '内存',
      facts: [
        { label: '总内存', value: formatMegabytes(system.totalMemory) },
        { label: '可用内存', value: formatMegabytes(system.availableMemory) },
        { label: '工作集', value: formatMegabytes(system.workingSet) },
        { label: '私有内存', value: formatMegabytes(system.privateMemory) },
        { label: 'GC 内存', value: formatMegabytes(system.gcMemory) },
      ],
    },
    {
      key: 'time',
      title: '时间',
      facts: [
        { label: '服务器时间', value: system.serverTime ?? '' },
        { label: '运行时间', value: system.openTime ?? '' },
        { label: '进程时间', value: system.processSeconds ? `${system.processSeconds} s` : '' },
        { label: '启动时间', value: system.startedAt ?? '' },
        { label: 'GC', value: system.gc ?? '', title: system.gc },
      ],
    },
  ];
});

const detailActions = computed<DetailAction[]>(() => {
  const m = model.value;
  if (!m) return [];
  const nameValueColumns = [
    { colKey: 'name', title: $t('名称'), ellipsis: true },
    { colKey: 'value', title: $t('值'), minWidth: 240, ellipsis: true },
  ];
  return [
    {
      key: 'variables',
      label: '服务器变量',
      count: m.headers.length + m.requestInfo.length,
      columns: nameValueColumns,
      rows: [...m.headers, ...m.requestInfo],
    },
    {
      key: 'sessions',
      label: '会话',
      count: m.sessions.length,
      columns: nameValueColumns,
      rows: m.sessions,
    },
    {
      key: 'modules',
      label: '进程模块',
      count: m.modules.length,
      columns: [
        { colKey: 'name', title: $t('文件名'), ellipsis: true },
        { colKey: 'companyName', title: $t('公司名称'), minWidth: 180, ellipsis: true },
        { colKey: 'fileName', title: $t('完整路径'), minWidth: 280, ellipsis: true },
      ],
      rows: m.modules,
    },
    {
      key: 'assemblies',
      label: '程序集',
      count: m.assemblies.length,
      columns: [
        { colKey: 'name', title: $t('程序集名称'), ellipsis: true },
        { colKey: 'title', title: $t('标题'), minWidth: 160, ellipsis: true },
        { colKey: 'fileVersion', title: $t('文件版本'), ellipsis: true },
        { colKey: 'version', title: $t('程序集版本'), minWidth: 160, ellipsis: true },
        { colKey: 'compileTime', title: $t('编译时间'), minWidth: 170, ellipsis: true },
      ],
      rows: m.assemblies,
    },
  ];
});

function openDetail(action: DetailAction) {
  activeDetail.value = action;
  detailVisible.value = true;
}

async function load() {
  loading.value = true;
  error.value = '';
  denied.value = false;
  try {
    const [main, vars, modules, assemblies, session, cache] = await Promise.all([
      getData<Record<string, unknown>>('/Admin/Index/Main'),
      getData<{ server?: unknown; request?: unknown }>('/Admin/Index/ServerVarList'),
      getData<unknown>('/Admin/Index/ProcessList'),
      getData<unknown>('/Admin/Index/AssemblyList'),
      getData<{ items?: unknown; extra?: unknown }>('/Admin/Index/SessionList'),
      getData<{ count?: number }>('/Admin/Index/CacheList'),
    ]);
    const sessionBody = session ?? {};
    model.value = {
      system: asRecord(main),
      headers: asRows(vars?.server),
      requestInfo: asRows(vars?.request),
      modules: asObjects(modules),
      assemblies: asObjects(assemblies),
      sessions: [...asRows(sessionBody.items), ...asRows(sessionBody.extra)],
      cacheCount: Number(cache?.count ?? 0) || 0,
    };
  } catch (ex) {
    model.value = null;
    if (httpStatusOf(ex) === 403) denied.value = true;
    else error.value = $t('服务器信息加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.server-page {
  max-width: var(--cube-content-max, 1440px);
  margin: 0 auto;
}
.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.page-head h2 {
  margin: 0;
  font-size: 20px;
}
.server-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
  gap: 12px;
}
.server-facts {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px 12px;
  margin: 0;
  font-size: 13px;
}
.server-facts dt {
  color: var(--td-text-color-secondary);
  white-space: nowrap;
}
.server-facts dd {
  margin: 0;
  min-width: 0;
  color: var(--td-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.server-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.server-actions-count {
  display: inline-block;
  margin-left: 6px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--td-bg-color-container-hover);
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
}
</style>
