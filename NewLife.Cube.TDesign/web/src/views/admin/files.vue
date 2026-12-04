<!--
  文件管理（H-05）：路径导航 + 文件表 + 上传/下载/删除/压缩/解压/复制/移动/新建文件夹/重命名 + 存储分布。
  仅调用现有 /api/Admin/File/* 端点；路径穿越由后端 FileController 校验，前端只提交相对路径。
-->
<template>
  <div class="file-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('文件管理') }}</h2>
        <p>{{ $t('站点根目录下的文件浏览与维护。关闭 EnableFileManager 时后端返回 403，本页给出说明。') }}</p>
      </div>
      <t-space>
        <t-button theme="primary" :loading="uploading" @click="chooseUpload">
          <template #icon><upload-icon /></template>
          {{ $t('上传') }}
        </t-button>
        <t-button variant="outline" @click="openMkdir">
          <template #icon><folder-add-icon /></template>
          {{ $t('新建文件夹') }}
        </t-button>
        <t-button variant="outline" :loading="loading" @click="load()">{{ $t('刷新') }}</t-button>
        <input ref="uploadInput" type="file" class="hidden-input" @change="onUploadFile" />
      </t-space>
    </div>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert">
      <template #operation>
        <t-button size="small" variant="outline" @click="load()">{{ $t('重试') }}</t-button>
      </template>
    </t-alert>
    <t-alert v-if="tip" theme="success" :message="tip" class="page-alert" />

    <t-card :bordered="true">
      <div class="file-toolbar">
        <div class="path-line">
          <t-link theme="primary" @click="load('')">{{ $t('根目录') }}</t-link>
          <template v-for="(part, index) in pathParts" :key="index">
            <span class="path-sep">/</span>
            <t-link @click="load(pathParts.slice(0, index + 1).join('/'))">{{ part }}</t-link>
          </template>
        </div>
        <t-space>
          <t-select v-model="sort" size="small" class="sort-select" @change="load()">
            <t-option value="name" :label="$t('按名称')" />
            <t-option value="size" :label="$t('按大小')" />
            <t-option value="lastwrite" :label="$t('按时间')" />
          </t-select>
          <t-button size="small" variant="outline" :disabled="!clipboardName" @click="paste('copy')">{{ $t('粘贴复制') }}</t-button>
          <t-button size="small" variant="outline" :disabled="!clipboardName" @click="paste('move')">{{ $t('粘贴移动') }}</t-button>
          <t-button size="small" variant="text" :disabled="!clipboardName" @click="clearClipboard">{{ $t('清空剪切板') }}</t-button>
        </t-space>
      </div>

      <div v-if="clipboardName" class="clipboard-tip">
        {{ $t('剪切板：') }}{{ clipboardName }}{{ $t('（复制到目标目录后点击「粘贴复制」；移动则点击「粘贴移动」）') }}
      </div>

      <t-table
        :data="items"
        :columns="columns"
        :loading="loading"
        row-key="raw"
        bordered
        size="small"
        :pagination="undefined"
        @row-dblclick="(context: any) => openItem(context.row)"
      >
        <template #name="{ row }">
          <t-link v-if="row.Directory || row.directory" theme="primary" @click="openItem(row)">
            <folder-icon v-if="row.Directory || row.directory" class="dir-icon" />
            {{ row.Name || row.name }}
          </t-link>
          <span v-else class="file-name">
            <file-icon class="dir-icon" />
            {{ row.Name || row.name }}
          </span>
        </template>
        <template #size="{ row }">{{ row.Size || row.size || '-' }}</template>
        <template #lastWrite="{ row }">{{ formatLastWrite(row.LastWrite || row.lastWrite) }}</template>
        <template #type="{ row }">{{ row.Directory || row.directory ? '目录' : '文件' }}</template>
        <template #operations="{ row }">
          <t-space size="4px">
            <t-link v-if="!(row.Directory || row.directory)" theme="primary" @click="download(row)">{{ $t('下载') }}</t-link>
            <t-link theme="primary" @click="compress(row)">{{ $t('压缩') }}</t-link>
            <t-link theme="primary" @click="decompress(row)">{{ $t('解压') }}</t-link>
            <t-link theme="primary" @click="copy(row)">{{ $t('复制') }}</t-link>
            <t-link theme="primary" @click="openRename(row)">{{ $t('重命名') }}</t-link>
            <t-link theme="danger" @click="confirmDelete(row)">{{ $t('删除') }}</t-link>
          </t-space>
        </template>
        <template #empty>
          <t-empty :description="$t('目录为空')" />
        </template>
      </t-table>
    </t-card>

    <t-card v-if="distribution.length" :title="$t('存储分布（当前目录）')" :bordered="true" class="dist-card">
      <div v-for="item in distribution" :key="item.type" class="dist-row">
        <span class="dist-name">{{ item.type }}</span>
        <t-progress :percentage="item.percent" :label="false" class="dist-bar" />
        <span class="dist-size">{{ item.size }}</span>
      </div>
    </t-card>

    <t-dialog v-model:visible="rename.visible" :header="$t('重命名')" width="420px" :footer="false">
      <t-alert v-if="rename.error" theme="error" :message="rename.error" class="page-alert" />
      <t-input v-model="rename.name" :placeholder="$t('新名称（含扩展名）')" clearable />
      <div class="dialog-actions">
        <t-button variant="outline" @click="rename.visible = false">{{ $t('取消') }}</t-button>
        <t-button theme="primary" :loading="rename.saving" @click="doRename">{{ $t('保存') }}</t-button>
      </div>
    </t-dialog>

    <t-dialog v-model:visible="mkdir.visible" :header="$t('新建文件夹')" width="420px" :footer="false">
      <t-alert v-if="mkdir.error" theme="error" :message="mkdir.error" class="page-alert" />
      <t-input v-model="mkdir.name" :placeholder="$t('文件夹名称')" clearable @enter="doMkdir" />
      <div class="dialog-actions">
        <t-button variant="outline" @click="mkdir.visible = false">{{ $t('取消') }}</t-button>
        <t-button theme="primary" :loading="mkdir.saving" @click="doMkdir">{{ $t('创建') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, reactive, ref } from 'vue';
import { DialogPlugin, MessagePlugin } from 'tdesign-vue-next';
import { FileIcon, FolderAddIcon, FolderIcon, UploadIcon } from 'tdesign-icons-vue-next';
import { api } from '@/api';

interface FileRow {
  Name?: string;
  name?: string;
  FullName?: string;
  fullName?: string;
  Raw?: string;
  raw?: string;
  Directory?: boolean;
  directory?: boolean;
  Size?: string;
  size?: string;
  LastWrite?: string;
  lastWrite?: string;
}

const items = ref<FileRow[]>([]);
const currentPath = ref('');
const sort = ref('name');
const loading = ref(false);
const uploading = ref(false);
const error = ref('');
const tip = ref('');
const clipboardName = ref('');
const uploadInput = ref<HTMLInputElement | null>(null);

const columns = [
  { colKey: 'name', title: '名称', minWidth: 280 },
  { colKey: 'size', title: '大小', width: 120, align: 'right' as const },
  { colKey: 'lastWrite', title: '修改时间', width: 180, align: 'center' as const },
  { colKey: 'type', title: '类型', width: 90, align: 'center' as const },
  { colKey: 'operations', title: '操作', width: 360, fixed: 'right' as const },
];

const pathParts = computed(() => currentPath.value.split('/').filter(Boolean));

const distribution = computed(() => {
  const buckets = new Map<string, number>();
  let total = 0;
  for (const row of items.value) {
    if (row.Directory || row.directory) continue;
    const name = row.Name || row.name || '';
    const ext = (name.split('.').pop() || '').toLowerCase();
    const type = ext || '无扩展名';
    const size = parseSize(row.Size || row.size || '0');
    buckets.set(type, (buckets.get(type) ?? 0) + size);
    total += size;
  }
  return Array.from(buckets.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([type, size]) => ({
      type,
      size: formatSize(size),
      percent: total > 0 ? Math.round((size / total) * 100) : 0,
    }));
});

function parseSize(text: string): number {
  const match = /([\d.]+)\s*([kmgt]?b)?/i.exec(String(text));
  if (!match) return 0;
  const value = Number(match[1]) || 0;
  const unit = (match[2] || 'b').toLowerCase();
  const factor = { b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 }[unit] ?? 1;
  return value * factor;
}

function formatSize(size: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = size;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatLastWrite(value?: string): string {
  if (!value) return '-';
  return String(value).replace('T', ' ').slice(0, 19);
}

function rowPath(row: FileRow): string {
  return String(row.FullName || row.fullName || row.Raw || row.raw || '');
}

function isDirectory(row: FileRow): boolean {
  return !!(row.Directory || row.directory);
}

function buildUrl(path = ''): string {
  return `/api/Admin/File?r=${encodeURIComponent(path)}&sort=${encodeURIComponent(sort.value)}`;
}

async function load(path?: string) {
  if (path !== undefined) currentPath.value = path;
  loading.value = true;
  error.value = '';
  tip.value = '';
  try {
    const response = await api.client.request({
      url: '/api/Admin/File',
      method: 'GET',
      params: { r: currentPath.value || undefined, sort: sort.value || undefined },
    });
    const body = (response as unknown as { data?: { code?: number; message?: string; data?: FileRow[] } }).data;
    if (body?.code && body.code !== 0) {
      error.value = body.message || '文件列表加载失败';
      items.value = [];
      return;
    }
    items.value = Array.isArray(body?.data) ? body.data : [];
  } catch (ex: unknown) {
    const status = (ex as { response?: { status?: number } })?.response?.status;
    error.value = status === 403 ? '文件管理未启用（CubeSetting.EnableFileManager=false）或当前账号无权限' : ex instanceof Error ? ex.message : '文件列表加载失败';
    items.value = [];
  } finally {
    loading.value = false;
  }
}

function openItem(row: FileRow) {
  if (isDirectory(row)) {
    void load(rowPath(row));
    return;
  }
  void download(row);
}

function chooseUpload() {
  uploadInput.value?.click();
}

async function onUploadFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  uploading.value = true;
  error.value = '';
  try {
    const form = new FormData();
    form.append('r', currentPath.value);
    form.append('file', file);
    await api.client.request({ url: '/api/Admin/File/Upload', method: 'POST', data: form, headers: { 'Content-Type': 'multipart/form-data' } });
    tip.value = `已上传 ${file.name}`;
    MessagePlugin.success($t('上传成功'));
    await load();
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '上传失败';
    MessagePlugin.error(error.value);
  } finally {
    uploading.value = false;
  }
}

async function download(row: FileRow) {
  try {
    const response = await api.client.request({
      url: '/api/Admin/File/Download',
      method: 'POST',
      params: { r: rowPath(row) },
      responseType: 'blob',
    });
    const blob = response instanceof Blob ? response : ((response as unknown as { data?: Blob }).data ?? null);
    if (!blob) {
      MessagePlugin.error($t('下载失败：未收到文件流'));
      return;
    }
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = String(row.Name || row.name || 'download');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '下载失败');
  }
}

async function postAction(action: string, data: Record<string, unknown>, success: string) {
  try {
    // [ApiController] 只从 route/query/form 绑定简单参数，动作参数走查询串
    await api.client.request({ url: `/api/Admin/File/${action}`, method: 'POST', params: data });
    tip.value = success;
    MessagePlugin.success(success);
    await load();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
  }
}

function compress(row: FileRow) {
  void postAction('Compress', { r: rowPath(row) }, '压缩完成');
}

function decompress(row: FileRow) {
  void postAction('Decompress', { r: rowPath(row) }, '解压完成');
}

async function copy(row: FileRow) {
  try {
    await api.client.request({ url: '/api/Admin/File/Copy', method: 'POST', params: { r: currentPath.value, f: rowPath(row) } });
    clipboardName.value = String(row.Name || row.name || '');
    tip.value = `已加入剪切板：${clipboardName.value}`;
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '复制失败');
  }
}

async function paste(mode: 'copy' | 'move') {
  if (!clipboardName.value) return;
  const action = mode === 'copy' ? 'Paste' : 'Move';
  await postAction(action, { r: currentPath.value }, mode === 'copy' ? '已粘贴复制' : '已移动');
  clipboardName.value = '';
}

async function clearClipboard() {
  await postAction('ClearClipboard', { r: currentPath.value }, '剪切板已清空');
  clipboardName.value = '';
}

function confirmDelete(row: FileRow) {
  const name = String(row.Name || row.name || '');
  const dialog = DialogPlugin.confirm({
    header: '删除确认',
    body: `确认删除「${name}」？目录会连同内容一起删除，操作不可恢复。`,
    theme: 'warning',
    confirmBtn: { content: '删除', theme: 'danger' },
    onConfirm: async () => {
      dialog.destroy();
      await postAction('Delete', { r: rowPath(row) }, '已删除');
    },
  });
}

const rename = reactive({ visible: false, name: '', error: '', saving: false, row: null as FileRow | null });
const mkdir = reactive({ visible: false, name: '', error: '', saving: false });

/** 名称校验：非空且不含 / \ .. */
function validateName(value: string): string {
  const name = value.trim();
  if (!name) return '请输入名称';
  if (name.includes('/') || name.includes('\\') || name.includes('..')) return '名称不能包含 / \\ 或 ..';
  return '';
}

/** 新建目录/重命名统一走表单提交（后端按 form 绑定 r、name） */
async function submitForm(action: string, r: string, name: string) {
  const form = new FormData();
  form.append('r', r);
  form.append('name', name);
  await api.client.request({
    url: `/api/Admin/File/${action}`,
    method: 'POST',
    data: form,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

function openMkdir() {
  mkdir.visible = true;
  mkdir.name = '';
  mkdir.error = '';
  mkdir.saving = false;
}

async function doMkdir() {
  const nextName = mkdir.name.trim();
  const invalid = validateName(nextName);
  if (invalid) {
    mkdir.error = invalid;
    return;
  }
  mkdir.saving = true;
  mkdir.error = '';
  try {
    await submitForm('Mkdir', currentPath.value, nextName);
    mkdir.visible = false;
    MessagePlugin.success($t('文件夹已创建'));
    await load();
  } catch (ex) {
    mkdir.error = ex instanceof Error ? ex.message : '创建失败';
  } finally {
    mkdir.saving = false;
  }
}

function openRename(row: FileRow) {
  rename.visible = true;
  rename.name = String(row.Name || row.name || '');
  rename.error = '';
  rename.saving = false;
  rename.row = row;
}

async function doRename() {
  const row = rename.row;
  const nextName = rename.name.trim();
  if (!row) return;
  const invalid = validateName(nextName);
  if (invalid) {
    rename.error = invalid;
    return;
  }
  rename.saving = true;
  rename.error = '';
  try {
    await submitForm('Rename', rowPath(row), nextName);
    rename.visible = false;
    MessagePlugin.success($t('重命名完成'));
    await load();
  } catch (ex) {
    rename.error = ex instanceof Error ? ex.message : '重命名失败';
  } finally {
    rename.saving = false;
  }
}

onMounted(() => void load());
</script>

<style scoped>
.file-page {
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
.page-alert {
  margin-bottom: 12px;
}
.file-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.path-line {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 13px;
}
.path-sep {
  color: var(--td-text-color-placeholder);
}
.sort-select {
  width: 120px;
}
.clipboard-tip {
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-brand-color-light);
  color: var(--td-brand-color);
  font-size: 12px;
}
.dir-icon {
  margin-right: 4px;
  color: var(--td-brand-color);
}
.file-name {
  display: inline-flex;
  align-items: center;
}
.dist-card {
  margin-top: 16px;
}
.dist-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.dist-name {
  width: 90px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}
.dist-bar {
  flex: 1;
}
.dist-size {
  width: 90px;
  text-align: right;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
.hidden-input {
  display: none;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
