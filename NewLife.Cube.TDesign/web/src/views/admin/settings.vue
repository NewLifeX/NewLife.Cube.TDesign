<!--
  设置中心（H-04）：6 个单对象配置 + 4 个列表型配置。
  单对象配置内嵌表单直接读写；列表型配置跳到对应实体页，保持一处维护。
-->
<template>
  <div class="settings-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('设置中心') }}</h2>
        <p>{{ $t('基本/系统/星尘/数据中间件/魔方/TDesign 皮肤为单对象配置；短信/邮件/OAuth/访问规则为列表型配置。') }}</p>
      </div>
    </div>

    <t-tabs v-model="active" class="settings-tabs" @change="onTabChange">
      <t-tab-panel v-for="entry in entries" :key="entry.controller" :value="entry.controller" :label="titleOf(entry)" />
    </t-tabs>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert">
      <template #operation>
        <t-button size="small" variant="outline" @click="loadCurrent">{{ $t('重试') }}</t-button>
      </template>
    </t-alert>
    <t-alert v-if="savedTip" theme="success" :message="savedTip" class="page-alert" />

    <t-card v-if="current" :title="titleOf(current)" :bordered="true">
      <!-- 列表型配置：跳转实体页 -->
      <template v-if="current.kind === 'list'">
        <t-alert theme="info" :message="`${titleOf(current)} 是列表型配置，使用标准实体页维护。`" />
        <div class="list-entry">
          <t-button theme="primary" @click="openList(current)">{{ $t('打开列表管理') }}</t-button>
          <span v-if="listCount != null" class="muted">{{ $t('当前约') }} {{ listCount }} {{ $t('条记录') }}</span>
        </div>
      </template>

      <!-- 单对象配置：内嵌表单 -->
      <template v-else>
        <t-loading :loading="loading" size="small" style="width: 100%">
          <t-form :data="formData" label-align="top">
            <div class="form-grid">
              <t-form-item
                v-for="field in fields"
                :key="field.name"
                :label="field.displayName || field.name"
                :required-mark="!!field.required"
                :class="{ wide: isWideField(field) }"
                :status="fieldErrors[field.name] ? 'error' : undefined"
              >
                <FieldInput :field="field" v-model="formData[formKeyOf(field)]" :upload-type="current.path" />
                <div v-if="field.description && field.description !== (field.displayName || field.name)" class="field-description">
                  {{ field.description }}
                </div>
                <div v-if="fieldErrors[field.name]" class="field-error">{{ fieldErrors[field.name] }}</div>
              </t-form-item>
            </div>
          </t-form>
          <div class="form-actions">
            <t-button theme="primary" :loading="saving" @click="save">{{ $t('保存') }}</t-button>
            <t-button variant="outline" :loading="loading" @click="loadCurrent">{{ $t('重置') }}</t-button>
          </div>
        </t-loading>
      </template>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { ApiError, resolveModelKey, type DataField } from '@newlifex/cube';
import { api } from '@/api';
import FieldInput from '@/components/FieldInput.vue';
import { normalizeFieldValue } from '@/utils/form';

interface SettingsEntry {
  controller: string;
  path: string;
  kind: 'form' | 'list';
  /** 界面标题词条；优先于 /meta 标题，避免服务端标题未翻译时显示英文 */
  title?: string;
}

const entries: SettingsEntry[] = [
  { controller: 'Core', path: '/Admin/Core', kind: 'form' },
  { controller: 'Sys', path: '/Admin/Sys', kind: 'form' },
  { controller: 'Star', path: '/Admin/Star', kind: 'form' },
  { controller: 'XCode', path: '/Admin/XCode', kind: 'form' },
  { controller: 'Cube', path: '/Admin/Cube', kind: 'form' },
  { controller: 'TDesign', path: '/Admin/TDesign', kind: 'form', title: 'TDesign 皮肤设置' },
  { controller: 'SmsConfig', path: '/Admin/SmsConfig', kind: 'list' },
  { controller: 'MailConfig', path: '/Admin/MailConfig', kind: 'list' },
  { controller: 'OAuthConfig', path: '/Admin/OAuthConfig', kind: 'list' },
  { controller: 'AccessRule', path: '/Admin/AccessRule', kind: 'list' },
];

const router = useRouter();
const active = ref('Core');
const titles = reactive<Record<string, string>>({});
const fields = ref<DataField[]>([]);
const formData = reactive<Record<string, unknown>>({});
const fieldErrors = reactive<Record<string, string>>({});
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const savedTip = ref('');
const listCount = ref<number | null>(null);

const current = computed(() => entries.find((entry) => entry.controller === active.value));

function titleOf(entry: SettingsEntry): string {
  if (entry.title) return $t(entry.title);
  return titles[entry.controller] || entry.controller;
}

function formKeyOf(field: DataField): string {
  return resolveModelKey(field, formData);
}

function isWideField(field: DataField): boolean {
  const itemType = (field.itemType ?? '').toLowerCase();
  return ['textarea', 'html', 'markdown', 'richtext', 'json', 'code'].includes(itemType) || ((field.typeName ?? '') === 'String' && (field.length ?? 0) >= 300);
}

async function loadMeta(entry: SettingsEntry): Promise<DataField[]> {
  const res = await api.page.getPage(entry.path);
  const meta = (res.data ?? {}) as Record<string, any>;
  const title = meta.entity?.displayName || meta.entity?.name;
  if (title) titles[entry.controller] = title;
  if (entry.kind === 'list') return [];
  const list: DataField[] = meta.editForm ?? meta.addForm ?? meta.form ?? meta.fields?.form?.editForm ?? meta.fields?.form?.addForm ?? [];
  return Array.isArray(list) ? list : [];
}

async function loadCurrent() {
  const entry = current.value;
  if (!entry) return;
  loading.value = true;
  error.value = '';
  savedTip.value = '';
  listCount.value = null;
  Object.keys(fieldErrors).forEach((key) => delete fieldErrors[key]);
  try {
    if (entry.kind === 'list') {
      const res = await api.page.getList(entry.path, { pageIndex: 1, pageSize: 1 });
      listCount.value = Number(res.page?.totalCount ?? 0) || 0;
      return;
    }
    fields.value = await loadMeta(entry);
    const res = await api.page.getList(entry.path, {});
    const data = (res.data && typeof res.data === 'object' && !Array.isArray(res.data) ? res.data : {}) as Record<string, unknown>;
    Object.keys(formData).forEach((key) => delete formData[key]);
    for (const field of fields.value) {
      const sourceKey = resolveModelKey(field, data);
      if (sourceKey in data) formData[formKeyOf(field)] = data[sourceKey];
    }
  } catch (ex: unknown) {
    const status = (ex as { response?: { status?: number } })?.response?.status;
    error.value = status === 403 ? '没有修改系统设置的权限' : ex instanceof Error ? ex.message : '设置加载失败';
  } finally {
    loading.value = false;
  }
}

async function save() {
  const entry = current.value;
  if (!entry) return;
  saving.value = true;
  error.value = '';
  savedTip.value = '';
  Object.keys(fieldErrors).forEach((key) => delete fieldErrors[key]);
  try {
    const data: Record<string, unknown> = {};
    for (const field of fields.value) {
      const key = formKeyOf(field);
      if (key in formData) data[field.mapField || field.name] = normalizeFieldValue(field, formData[key]);
    }
    await api.client.put(entry.path, data);
    savedTip.value = '设置已保存';
    MessagePlugin.success($t('设置已保存'));
    await loadCurrent();
  } catch (ex) {
    if (ex instanceof ApiError) {
      for (const item of ex.fieldErrors ?? []) fieldErrors[item.field] = item.message;
    }
    error.value = ex instanceof Error ? ex.message : '保存失败';
    MessagePlugin.error(error.value);
  } finally {
    saving.value = false;
  }
}

function openList(entry: SettingsEntry) {
  void router.push(entry.path);
}

function onTabChange(value: string) {
  active.value = value;
  void loadCurrent();
}

onMounted(async () => {
  // 预热标题：并发读取各配置页 /meta，失败的保持控制器名
  await Promise.all(
    entries.map(async (entry) => {
      try {
        await loadMeta(entry);
      } catch {
        /* 标题失败不阻塞 */
      }
    }),
  );
  await loadCurrent();
});
</script>

<style scoped>
.settings-page {
  max-width: 1200px;
  margin: 0 auto;
}
.page-head {
  margin-bottom: 12px;
}
.page-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.page-head p {
  margin: 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.settings-tabs {
  margin-bottom: 12px;
}
.page-alert {
  margin-bottom: 12px;
}
.list-entry {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.muted {
  color: var(--td-text-color-placeholder);
  font-size: 13px;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.form-grid :deep(.wide) {
  grid-column: span 2;
}
.form-grid :deep(.t-form__item) {
  min-width: 0;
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
.form-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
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
