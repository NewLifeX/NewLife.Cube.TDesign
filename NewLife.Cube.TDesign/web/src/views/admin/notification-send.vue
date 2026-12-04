<!--
  通知发送（H-06）：发布通知、投递记录与模板管理。
  端点：/api/Admin/NotificationSend/{Send,Records,Templates,SaveTemplate,DeleteTemplate,Retry}。
-->
<template>
  <div class="notify-send-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('通知发送') }}</h2>
        <p>{{ $t('发布站内信与外部渠道通知，查看投递记录并维护模板。需要通知管理权限。') }}</p>
      </div>
      <t-button variant="outline" :loading="loading" @click="reload">{{ $t('刷新') }}</t-button>
    </div>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert">
      <template #operation>
        <t-button size="small" variant="outline" @click="reload">{{ $t('重试') }}</t-button>
      </template>
    </t-alert>
    <t-alert v-if="tip" theme="success" :message="tip" class="page-alert" />

    <t-tabs v-model="tab" @change="onTabChange">
      <t-tab-panel value="send" :label="$t('发送通知')">
        <t-card :bordered="true">
          <t-form :data="form" label-align="top">
            <div class="form-grid">
              <t-form-item :label="$t('标题')" required-mark>
                <t-input v-model="form.title" :placeholder="$t('请输入通知标题')" clearable />
              </t-form-item>
              <t-form-item :label="$t('分类')">
                <t-input v-model="form.category" :placeholder="$t('如 Business/Task/System')" clearable />
              </t-form-item>
              <t-form-item :label="$t('级别')">
                <t-select v-model="form.level" style="width: 100%">
                  <t-option value="Info" label="Info" />
                  <t-option value="Warning" label="Warning" />
                  <t-option value="Error" label="Error" />
                  <t-option value="Urgent" label="Urgent" />
                </t-select>
              </t-form-item>
              <t-form-item :label="$t('链接')">
                <t-input v-model="form.link" :placeholder="$t('点击通知跳转的站内路径')" clearable />
              </t-form-item>
              <t-form-item :label="$t('内容')" class="wide" required-mark>
                <t-textarea v-model="form.content" :autosize="{ minRows: 4 }" :placeholder="$t('请输入通知正文')" />
              </t-form-item>
              <t-form-item :label="$t('渠道')">
                <t-select v-model="form.channels" multiple clearable style="width: 100%">
                  <t-option v-for="channel in CHANNELS" :key="channel" :value="channel" :label="channel" />
                </t-select>
              </t-form-item>
              <t-form-item :label="$t('范围')">
                <t-radio-group v-model="form.scope" variant="default-filled">
                  <t-radio-button value="Each">{{ $t('每人独立已读') }}</t-radio-button>
                  <t-radio-button value="Any">{{ $t('团队任一已读') }}</t-radio-button>
                </t-radio-group>
              </t-form-item>
              <t-form-item :label="$t('业务编号')">
                <t-input v-model="form.bizId" :placeholder="$t('可选，相同编号 5 分钟内幂等')" clearable />
              </t-form-item>
              <t-form-item :label="$t('过期时间')">
                <t-date-picker v-model="form.expireTime" enable-time-picker value-type="YYYY-MM-DD HH:mm:ss" style="width: 100%" clearable />
              </t-form-item>
              <t-form-item :label="$t('用户编号')">
                <t-input v-model="form.userIds" :placeholder="$t('逗号分隔，可空')" clearable />
              </t-form-item>
              <t-form-item :label="$t('角色编号')">
                <t-input v-model="form.roleIds" :placeholder="$t('逗号分隔，可空')" clearable />
              </t-form-item>
              <t-form-item :label="$t('部门编号')">
                <t-input v-model="form.departmentIds" :placeholder="$t('逗号分隔，可空')" clearable />
              </t-form-item>
              <t-form-item :label="$t('选项')">
                <t-space direction="vertical">
                  <t-checkbox v-model="form.all">{{ $t('全员广播（与团队任一已读互斥）') }}</t-checkbox>
                  <t-checkbox v-model="form.toAdmins">{{ $t('发送给系统管理员') }}</t-checkbox>
                  <t-checkbox v-model="form.cancelOnRead">{{ $t('任一渠道已读后取消未发送渠道') }}</t-checkbox>
                </t-space>
              </t-form-item>
            </div>
          </t-form>
          <div class="form-actions">
            <t-button theme="primary" :loading="sending" @click="send">{{ $t('发布通知') }}</t-button>
          </div>
        </t-card>
      </t-tab-panel>

      <t-tab-panel value="records" :label="$t('投递记录')">
        <t-card :bordered="true">
          <div class="filter-bar">
            <t-input v-model="recordQuery.key" :placeholder="$t('关键字')" clearable class="filter-input" @enter="loadRecords" />
            <t-select v-model="recordQuery.channel" clearable :placeholder="$t('渠道')" class="filter-select">
              <t-option v-for="channel in CHANNELS" :key="channel" :value="channel" :label="channel" />
            </t-select>
            <t-select v-model="recordQuery.success" clearable :placeholder="$t('发送结果')" class="filter-select">
              <t-option :value="true" :label="$t('成功')" />
              <t-option :value="false" :label="$t('失败')" />
            </t-select>
            <t-button theme="primary" :loading="loading" @click="loadRecords">{{ $t('查询') }}</t-button>
          </div>
          <div class="cube-table-scroll">
            <t-table :data="records" :columns="recordColumns" :loading="loading" row-key="id" bordered>
            <template #success="{ row }">
              <t-tag size="small" :theme="row.success === false ? 'danger' : 'success'" variant="light">
                {{ row.success === false ? '失败' : '成功' }}
              </t-tag>
            </template>
            <template #read="{ row }">
              <t-tag size="small" :theme="row.read ? 'success' : 'default'" variant="light">{{ row.read ? '已读' : '未读' }}</t-tag>
            </template>
            <template #operations="{ row }">
              <t-link v-if="row.success === false" theme="primary" @click="retry(row)">{{ $t('重试') }}</t-link>
              <span v-else class="muted">—</span>
            </template>
            <template #empty><t-empty :description="$t('暂无投递记录')" /></template>
          </t-table>
          </div>
        </t-card>
      </t-tab-panel>

      <t-tab-panel value="templates" :label="$t('模板')">
        <t-card :bordered="true">
          <div class="filter-bar">
            <t-button theme="primary" @click="openTemplate()">{{ $t('新增模板') }}</t-button>
            <t-button variant="outline" :loading="loading" @click="loadTemplates">{{ $t('刷新') }}</t-button>
          </div>
          <div class="cube-table-scroll">
            <t-table :data="templates" :columns="templateColumns" :loading="loading" row-key="code" bordered>
            <template #operations="{ row }">
              <t-space size="4px">
                <t-link theme="primary" @click="openTemplate(row)">{{ $t('编辑') }}</t-link>
                <t-link theme="danger" @click="removeTemplate(row)">{{ $t('删除') }}</t-link>
              </t-space>
            </template>
            <template #empty><t-empty :description="$t('暂无模板')" /></template>
          </t-table>
          </div>
        </t-card>
      </t-tab-panel>
    </t-tabs>

    <t-dialog v-model:visible="template.visible" :header="template.editing ? '编辑模板' : '新增模板'" width="560px" :footer="false">
      <t-alert v-if="template.error" theme="error" :message="template.error" class="page-alert" />
      <t-form :data="template" label-align="top">
        <t-form-item :label="$t('编码')" required-mark>
          <t-input v-model="template.code" :disabled="template.editing" :placeholder="$t('如 task.done')" clearable />
        </t-form-item>
        <t-form-item :label="$t('标题')" required-mark>
          <t-input v-model="template.title" placeholder="支持 {name} 占位符" clearable />
        </t-form-item>
        <t-form-item :label="$t('内容')" required-mark>
          <t-textarea v-model="template.content" :autosize="{ minRows: 3 }" />
        </t-form-item>
        <t-form-item :label="$t('渠道')">
          <t-select v-model="template.channels" multiple clearable style="width: 100%">
            <t-option v-for="channel in CHANNELS" :key="channel" :value="channel" :label="channel" />
          </t-select>
        </t-form-item>
      </t-form>
      <div class="dialog-actions">
        <t-button variant="outline" @click="template.visible = false">{{ $t('取消') }}</t-button>
        <t-button theme="primary" :loading="template.saving" @click="saveTemplate">{{ $t('保存') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { api } from '@/api';

interface Envelope<T> {
  code?: number;
  message?: string;
  data?: T;
}

const CHANNELS = ['InApp', 'Mail', 'Sms', 'AppPush', 'Webhook', 'DingTalk', 'WeCom'];

const tab = ref('send');
const loading = ref(false);
const sending = ref(false);
const error = ref('');
const tip = ref('');

const form = reactive({
  title: '',
  content: '',
  category: 'Business',
  level: 'Info',
  link: '',
  channels: ['InApp'] as string[],
  scope: 'Each',
  bizId: '',
  expireTime: '',
  userIds: '',
  roleIds: '',
  departmentIds: '',
  all: false,
  toAdmins: false,
  cancelOnRead: true,
});

interface RecordRow {
  id?: number;
  bizId?: string;
  userId?: number;
  channel?: string;
  category?: string;
  level?: string;
  title?: string;
  success?: boolean;
  read?: boolean;
  handled?: boolean;
  createTime?: string;
  error?: string;
}

interface TemplateRow {
  code?: string;
  title?: string;
  content?: string;
  channels?: string;
  smsContent?: string;
  pushContent?: string;
}

const records = ref<RecordRow[]>([]);
const templates = ref<TemplateRow[]>([]);
const recordQuery = reactive({ key: '', channel: '', success: undefined as boolean | undefined });

const recordColumns = [
  { colKey: 'id', title: '编号', width: 100 },
  { colKey: 'channel', title: '渠道', width: 100 },
  { colKey: 'userId', title: '用户', width: 90 },
  { colKey: 'title', title: '标题', minWidth: 220 },
  { colKey: 'success', title: '结果', width: 90, align: 'center' as const },
  { colKey: 'read', title: '已读', width: 90, align: 'center' as const },
  { colKey: 'createTime', title: '时间', width: 170, align: 'center' as const },
  { colKey: 'operations', title: '操作', width: 90, align: 'center' as const },
];

const templateColumns = [
  { colKey: 'code', title: '编码', width: 180 },
  { colKey: 'title', title: '标题', minWidth: 240 },
  { colKey: 'channels', title: '渠道', width: 200 },
  { colKey: 'operations', title: '操作', width: 140, align: 'center' as const },
];

const template = reactive({
  visible: false,
  editing: false,
  code: '',
  title: '',
  content: '',
  channels: ['InApp'] as string[],
  saving: false,
  error: '',
});

async function request<T>(config: { url: string; method: string; params?: Record<string, unknown>; data?: unknown }): Promise<Envelope<T>> {
  const response = await api.client.request(config as never);
  return (response as unknown as { data?: Envelope<T> }).data ?? {};
}

function parseIds(text: string): number[] {
  return String(text ?? '')
    .split(',')
    .map((item) => Number(item.trim()))
    .filter((id) => Number.isFinite(id) && id > 0);
}

async function send() {
  error.value = '';
  tip.value = '';
  if (!form.title.trim() || !form.content.trim()) {
    error.value = '标题与内容不能为空';
    return;
  }
  if (form.all && form.scope === 'Any') {
    error.value = '全员广播与团队任一已读互斥';
    return;
  }
  sending.value = true;
  try {
    const body = {
      scope: form.scope,
      bizId: form.bizId || undefined,
      userIds: parseIds(form.userIds),
      roleIds: parseIds(form.roleIds),
      departmentIds: parseIds(form.departmentIds),
      all: form.all,
      toAdmins: form.toAdmins,
      category: form.category || undefined,
      level: form.level || undefined,
      title: form.title.trim(),
      content: form.content.trim(),
      link: form.link || undefined,
      channels: form.channels.length ? form.channels : ['InApp'],
      cancelOnRead: form.cancelOnRead,
      expireTime: form.expireTime || undefined,
    };
    const res = await request<{ recipients?: number; records?: number; bizIds?: string[]; skipped?: boolean }>({
      url: '/Admin/NotificationSend/Send',
      method: 'POST',
      data: body,
    });
    if (res.code && res.code !== 0) {
      error.value = res.message || '发布失败';
      return;
    }
    tip.value = res.data?.skipped
      ? '相同业务编号 5 分钟内已发布，本次已跳过'
      : `已发布：收件人 ${res.data?.recipients ?? 0}，投递记录 ${res.data?.records ?? 0}`;
    MessagePlugin.success(tip.value);
    form.title = '';
    form.content = '';
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '发布失败';
    MessagePlugin.error(error.value);
  } finally {
    sending.value = false;
  }
}

async function loadRecords() {
  loading.value = true;
  error.value = '';
  try {
    const res = await request<RecordRow[]>({
      url: '/Admin/NotificationSend/Records',
      method: 'GET',
      params: { key: recordQuery.key || undefined, channel: recordQuery.channel || undefined, success: recordQuery.success },
    });
    if (res.code && res.code !== 0) {
      error.value = res.message || '投递记录加载失败';
      return;
    }
    records.value = Array.isArray(res.data) ? res.data : [];
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '投递记录加载失败';
  } finally {
    loading.value = false;
  }
}

async function retry(row: RecordRow) {
  if (!row.id) return;
  try {
    const res = await request({ url: '/Admin/NotificationSend/Retry', method: 'POST', params: { id: row.id } });
    if (res.code && res.code !== 0) {
      MessagePlugin.error(res.message || '重试失败');
      return;
    }
    MessagePlugin.success($t('已提交重试'));
    await loadRecords();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '重试失败');
  }
}

async function loadTemplates() {
  loading.value = true;
  error.value = '';
  try {
    const res = await request<TemplateRow[]>({ url: '/Admin/NotificationSend/Templates', method: 'GET' });
    if (res.code && res.code !== 0) {
      error.value = res.message || '模板加载失败';
      return;
    }
    templates.value = Array.isArray(res.data) ? res.data : [];
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '模板加载失败';
  } finally {
    loading.value = false;
  }
}

function openTemplate(row?: TemplateRow) {
  template.visible = true;
  template.editing = !!row;
  template.code = row?.code ?? '';
  template.title = row?.title ?? '';
  template.content = row?.content ?? '';
  template.channels = (row?.channels ?? 'InApp').split(',').map((item) => item.trim()).filter(Boolean);
  template.error = '';
}

async function saveTemplate() {
  if (!template.code.trim() || !template.title.trim() || !template.content.trim()) {
    template.error = '编码、标题与内容不能为空';
    return;
  }
  template.saving = true;
  template.error = '';
  try {
    const res = await request({
      url: '/Admin/NotificationSend/SaveTemplate',
      method: 'POST',
      data: {
        code: template.code.trim(),
        title: template.title.trim(),
        content: template.content.trim(),
        channels: template.channels.join(','),
      },
    });
    if (res.code && res.code !== 0) {
      template.error = res.message || '保存失败';
      return;
    }
    template.visible = false;
    MessagePlugin.success($t('模板已保存'));
    await loadTemplates();
  } catch (ex) {
    template.error = ex instanceof Error ? ex.message : '保存失败';
  } finally {
    template.saving = false;
  }
}

async function removeTemplate(row: TemplateRow) {
  if (!row.code || !window.confirm(`确认删除模板「${row.code}」？`)) return;
  try {
    const res = await request({ url: '/Admin/NotificationSend/DeleteTemplate', method: 'POST', params: { code: row.code } });
    if (res.code && res.code !== 0) {
      MessagePlugin.error(res.message || '删除失败');
      return;
    }
    MessagePlugin.success($t('模板已删除'));
    await loadTemplates();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
  }
}

function reload() {
  if (tab.value === 'records') void loadRecords();
  else if (tab.value === 'templates') void loadTemplates();
  else error.value = '';
}

function onTabChange(value: string) {
  tab.value = value;
  reload();
}

onMounted(() => {
  // 默认只加载模板，投递记录等用户切换后按需加载，避免无谓请求
  void loadTemplates();
});
</script>

<style scoped>
.notify-send-page {
  max-width: 1200px;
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
.page-alert {
  margin-bottom: 12px;
}
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.form-grid :deep(.wide) {
  grid-column: span 2;
}
.form-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.filter-input {
  width: 220px;
}
.filter-select {
  width: 140px;
}
.muted {
  color: var(--td-text-color-placeholder);
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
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
