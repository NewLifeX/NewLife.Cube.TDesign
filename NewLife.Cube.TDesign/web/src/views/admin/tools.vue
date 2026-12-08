<!--
  系统工具（H-06）：数据库结构与备份、值集浏览。
  数据全部来自现有接口：/api/Admin/Db*、/api/Admin/Lov；
  定时作业、工作台部件与通知发送由实体页/专用页承担，这里给出入口。
-->
<template>
  <div class="tools-page">
    <div class="page-head">
      <h2>{{ $t('系统工具') }}</h2>
      <p>{{ $t('数据库 · 值集 · 通知发送 · 工作台部件 · 定时作业') }}</p>
    </div>

    <t-tabs v-model="tab" class="tools-tabs">
      <t-tab-panel value="database" :label="$t('数据库')">
        <t-loading :loading="dbLoading" size="small" style="width: 100%">
          <t-alert v-if="dbError" theme="error" :message="dbError" class="page-alert">
            <template #operation>
              <t-button size="small" variant="outline" @click="loadDatabases">{{ $t('重试') }}</t-button>
            </template>
          </t-alert>

          <div class="tool-bar">
            <t-button variant="outline" :loading="dbLoading" @click="loadDatabases">{{ $t('刷新') }}</t-button>
            <t-button
              variant="outline"
              :disabled="!selectedDb || dbBusy"
              :loading="dbBusy"
              @click="runDbAction('Backup')"
            >{{ $t('备份') }}</t-button>
            <t-button
              variant="outline"
              :disabled="!selectedDb || dbBusy"
              :loading="dbBusy"
              @click="runDbAction('Compact')"
            >{{ $t('压缩') }}</t-button>
          </div>

          <t-table
            :data="databases"
            :columns="dbColumns"
            row-key="name"
            :hover="true"
            :row-class-name="dbRowClass"
            bordered
            @row-click="onDbRowClick"
          >
            <template #empty><t-empty :description="$t('暂无数据')" /></template>
          </t-table>

          <template v-if="selectedDb">
            <div class="schema-head">
              <span class="schema-title">{{ selectedDb }}</span>
              <t-radio-group v-model="dbView" variant="default-filled" size="small" @change="loadSchema">
                <t-radio-button value="tables">{{ $t('数据表') }}</t-radio-button>
                <t-radio-button value="entities">{{ $t('实体') }}</t-radio-button>
                <t-radio-button value="diff">{{ $t('结构差异') }}</t-radio-button>
              </t-radio-group>
            </div>

            <t-table
              v-if="dbView !== 'diff'"
              :data="schemaRows"
              :columns="schemaColumns"
              row-key="tableName"
              bordered
            >
              <template #empty><t-empty :description="$t('暂无数据')" /></template>
            </t-table>

            <template v-else>
              <t-table v-if="diffRows.length" :data="diffRows" :columns="diffColumns" row-key="tableName" bordered>
                <template #extraColumns="{ row }">
                  <t-space break-line>
                    <t-tag v-for="name in row.extraColumns" :key="name" size="small" variant="light">{{ name }}</t-tag>
                  </t-space>
                </template>
                <template #xmlFragment="{ row }">
                  <code class="xml-fragment">{{ row.xmlFragment }}</code>
                </template>
              </t-table>
              <t-alert v-else theme="success" :message="$t('数据库与实体模型结构一致')" />
            </template>
          </template>
        </t-loading>
      </t-tab-panel>

      <t-tab-panel value="lov" :label="$t('值集')">
        <t-loading :loading="lovLoading" size="small" style="width: 100%">
          <div class="tool-bar">
            <t-input v-model="lovKeyword" :placeholder="$t('搜索值集编码或名称')" clearable style="max-width: 320px" @enter="loadLov" />
            <t-button variant="outline" :loading="lovLoading" @click="loadLov">{{ $t('刷新') }}</t-button>
          </div>
          <t-alert v-if="lovError" theme="error" :message="lovError" class="page-alert">
            <template #operation>
              <t-button size="small" variant="outline" @click="loadLov">{{ $t('重试') }}</t-button>
            </template>
          </t-alert>
          <t-table :data="lovRows" :columns="lovColumns" row-key="lovCode" bordered>
            <template #empty><t-empty :description="$t('暂无数据')" /></template>
            <template #enabled="{ row }">
              <t-tag :theme="row.enabled === false ? 'default' : 'success'" size="small" variant="light">
                {{ row.enabled === false ? $t('禁用') : $t('启用') }}
              </t-tag>
            </template>
          </t-table>
        </t-loading>
      </t-tab-panel>

      <t-tab-panel value="more" :label="$t('更多工具')">
        <div class="tool-links">
          <button type="button" class="tool-tile" @click="router.push('/admin/notification-send')">
            <span class="tile-title">{{ $t('通知发送') }}</span>
            <span class="tile-desc">{{ $t('发布站内信与外部渠道通知，查看投递记录并维护模板。') }}</span>
          </button>
          <button type="button" class="tool-tile" @click="router.push('/Cube/CronJob')">
            <span class="tile-title">{{ $t('定时作业') }}</span>
            <span class="tile-desc">{{ $t('CronJob 调度与执行记录（实体页）') }}</span>
          </button>
          <button type="button" class="tool-tile" @click="router.push('/Cube/Widget')">
            <span class="tile-title">{{ $t('工作台部件') }}</span>
            <span class="tile-desc">{{ $t('Widget 部件配置（实体页）') }}</span>
          </button>
          <button type="button" class="tool-tile" @click="router.push('/admin/settings')">
            <span class="tile-title">{{ $t('设置中心') }}</span>
            <span class="tile-desc">{{ $t('单对象与列表型配置入口') }}</span>
          </button>
        </div>
      </t-tab-panel>
    </t-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { api } from '@/api';
import { translate as $t } from '@/utils/i18n';

interface DbItem {
  name?: string;
  Name?: string;
  connStr?: string;
  ConnStr?: string;
  type?: string;
  Type?: string;
  version?: string;
  Version?: string;
  tables?: number;
  Tables?: number;
  entities?: number;
  Entities?: number;
  backups?: number;
  Backups?: number;
}

interface SchemaColumn {
  name?: string;
  Name?: string;
  type?: string;
  Type?: string;
  length?: number;
  Length?: number;
  primaryKey?: boolean;
  PrimaryKey?: boolean;
}

interface SchemaTable {
  name?: string;
  Name?: string;
  tableName?: string;
  TableName?: string;
  displayName?: string;
  DisplayName?: string;
  count?: number;
  Count?: number;
  columns?: SchemaColumn[];
  Columns?: SchemaColumn[];
}

interface DiffTable {
  name?: string;
  Name?: string;
  tableName?: string;
  TableName?: string;
  extraColumns?: string[];
  ExtraColumns?: string[];
  xmlFragment?: string;
  XmlFragment?: string;
}

interface LovRow {
  lovCode?: string;
  name?: string;
  type?: string;
  source?: string;
  enabled?: boolean;
  remark?: string;
}

const router = useRouter();
const tab = ref('database');

const databases = ref<DbItem[]>([]);
const dbLoading = ref(false);
const dbError = ref('');
const dbBusy = ref(false);
const selectedDb = ref('');
const dbView = ref('tables');
const schemaRows = ref<SchemaTable[]>([]);
const diffRows = ref<DiffTable[]>([]);

const lovRows = ref<LovRow[]>([]);
const lovLoading = ref(false);
const lovError = ref('');
const lovKeyword = ref('');

const dbColumns = [
  { colKey: 'name', title: $t('连接名'), minWidth: 160 },
  { colKey: 'connStr', title: $t('连接字符串'), minWidth: 240, ellipsis: { showTitle: true } },
  { colKey: 'type', title: $t('类型'), width: 110 },
  { colKey: 'version', title: $t('版本'), minWidth: 160 },
  { colKey: 'tables', title: $t('数据表'), width: 90, align: 'right' as const },
  { colKey: 'entities', title: $t('实体'), width: 90, align: 'right' as const },
  { colKey: 'backups', title: $t('备份'), width: 90, align: 'right' as const },
];

const schemaColumns = [
  { colKey: 'name', title: $t('名称'), minWidth: 200 },
  { colKey: 'tableName', title: $t('表名'), minWidth: 180 },
  { colKey: 'count', title: $t('行数'), width: 110, align: 'right' as const },
  { colKey: 'columnCount', title: $t('字段数'), width: 100, align: 'right' as const },
];

const diffColumns = [
  { colKey: 'name', title: $t('实体'), minWidth: 180 },
  { colKey: 'tableName', title: $t('表名'), minWidth: 180 },
  { colKey: 'extraColumns', title: $t('多出字段'), minWidth: 220 },
  { colKey: 'xmlFragment', title: $t('模型片段'), minWidth: 320 },
];

const lovColumns = [
  { colKey: 'lovCode', title: 'Code', minWidth: 180 },
  { colKey: 'name', title: $t('名称'), minWidth: 180 },
  { colKey: 'type', title: 'Type', width: 120 },
  { colKey: 'source', title: 'Source', width: 120 },
  { colKey: 'enabled', title: $t('状态'), width: 100 },
  { colKey: 'remark', title: $t('备注'), minWidth: 200 },
];

function valueOf<T>(row: Record<string, unknown>, camel: string, pascal: string, fallback: T): T {
  const value = row[camel] ?? row[pascal];
  return (value === undefined || value === null ? fallback : value) as T;
}

async function requestBody<T>(url: string, method = 'GET', params?: Record<string, unknown>): Promise<T> {
  const response = (await api.client.request({ url, method, params })) as unknown as {
    data?: { code?: number; message?: string; data?: T };
  };
  const body = response?.data;
  if (body?.code && body.code !== 0) throw new Error(body.message || `HTTP ${body.code}`);
  return body?.data as T;
}

async function loadDatabases() {
  dbLoading.value = true;
  dbError.value = '';
  try {
    const list = await requestBody<DbItem[]>('/Admin/Db');
    databases.value = (list ?? []).map((item) => {
      const row = item as Record<string, unknown>;
      return {
        name: valueOf(row, 'name', 'Name', ''),
        connStr: valueOf(row, 'connStr', 'ConnStr', ''),
        type: valueOf(row, 'type', 'Type', ''),
        version: valueOf(row, 'version', 'Version', ''),
        tables: valueOf(row, 'tables', 'Tables', 0),
        entities: valueOf(row, 'entities', 'Entities', 0),
        backups: valueOf(row, 'backups', 'Backups', 0),
      };
    });
    if (!selectedDb.value && databases.value.length) selectedDb.value = databases.value[0].name || '';
    if (selectedDb.value) await loadSchema();
  } catch (error) {
    databases.value = [];
    dbError.value = error instanceof Error ? error.message : $t('数据库列表加载失败');
  } finally {
    dbLoading.value = false;
  }
}

function dbRowClass({ row }: { row: DbItem }): string {
  return row.name === selectedDb.value ? 'db-row-active' : '';
}

function onDbRowClick({ row }: { row: DbItem }) {
  if (!row.name || row.name === selectedDb.value) return;
  selectedDb.value = row.name;
  void loadSchema();
}

async function loadSchema() {
  if (!selectedDb.value) return;
  dbLoading.value = true;
  dbError.value = '';
  try {
    if (dbView.value === 'diff') {
      const list = await requestBody<DiffTable[]>('/Admin/Db/diff', 'GET', { name: selectedDb.value });
      diffRows.value = (list ?? []).map((item) => {
        const row = item as Record<string, unknown>;
        return {
          name: valueOf(row, 'name', 'Name', ''),
          tableName: valueOf(row, 'tableName', 'TableName', ''),
          extraColumns: valueOf<string[]>(row, 'extraColumns', 'ExtraColumns', []),
          xmlFragment: valueOf(row, 'xmlFragment', 'XmlFragment', ''),
        };
      });
      schemaRows.value = [];
    } else {
      const url = dbView.value === 'entities' ? '/Admin/Db/entities' : '/Admin/Db/tables';
      const list = await requestBody<SchemaTable[]>(url, 'GET', { name: selectedDb.value });
      schemaRows.value = (list ?? []).map((item) => {
        const row = item as Record<string, unknown>;
        const columns = valueOf<SchemaColumn[]>(row, 'columns', 'Columns', []);
        return {
          name: valueOf(row, 'name', 'Name', ''),
          tableName: valueOf(row, 'tableName', 'TableName', ''),
          count: valueOf(row, 'count', 'Count', 0),
          columnCount: columns.length,
        } as SchemaTable & { columnCount: number };
      });
      diffRows.value = [];
    }
  } catch (error) {
    dbError.value = error instanceof Error ? error.message : $t('结构加载失败');
  } finally {
    dbLoading.value = false;
  }
}

async function runDbAction(action: 'Backup' | 'Compact') {
  if (!selectedDb.value) return;
  dbBusy.value = true;
  try {
    await requestBody(`/Admin/Db/${action}`, 'POST', { name: selectedDb.value });
    MessagePlugin.success(action === 'Backup' ? $t('备份完成') : $t('压缩完成'));
    await loadDatabases();
  } catch (error) {
    MessagePlugin.error(error instanceof Error ? error.message : $t('操作失败'));
  } finally {
    dbBusy.value = false;
  }
}

async function loadLov() {
  lovLoading.value = true;
  lovError.value = '';
  try {
    const keyword = lovKeyword.value.trim();
    const data = await requestBody<LovRow[] | { items?: LovRow[] }>('/Admin/Lov', 'GET', keyword ? { Q: keyword } : undefined);
    lovRows.value = Array.isArray(data) ? data : data?.items ?? [];
  } catch (error) {
    lovRows.value = [];
    lovError.value = error instanceof Error ? error.message : $t('值集加载失败');
  } finally {
    lovLoading.value = false;
  }
}

onMounted(() => {
  void loadDatabases();
  void loadLov();
});
</script>

<style scoped>
.tools-page {
  max-width: var(--cube-content-max);
  margin: 0 auto;
}
.page-head {
  margin-bottom: 16px;
}
.page-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.page-head p {
  margin: 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}
.tool-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.page-alert {
  margin-bottom: 12px;
}
.schema-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 16px 0 8px;
}
.schema-title {
  font-weight: 600;
}
.xml-fragment {
  display: block;
  max-height: 180px;
  overflow: auto;
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 11px;
  white-space: pre;
}
.tool-links {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}
.tool-tile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px;
  text-align: left;
  border: 1px solid var(--td-component-border);
  border-radius: var(--cube-radius);
  background: var(--td-bg-color-container);
  cursor: pointer;
}
.tool-tile:hover {
  border-color: var(--td-brand-color);
}
.tile-title {
  font-weight: 600;
}
.tile-desc {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
:deep(.db-row-active) {
  background: var(--td-brand-color-light);
}
</style>
