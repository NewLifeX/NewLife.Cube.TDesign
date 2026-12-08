<!--
  字段控件：按共享包 resolveWidget 的结果渲染，不在皮肤里写 type switch。
  覆盖文本/大文本/布尔/数字/日期/时间/下拉/多选/密码/LOV/地区/时长/文件/图片/
  富文本/Markdown/Json/颜色/图标/Map；上传带类型与大小提示。
-->
<template>
  <!-- Cron 表达式（ItemType=cron）：六段输入 + 模板 + 人话预览，不能用纯文本框 -->
  <CronEditor
    v-if="isCronField"
    :model-value="modelValue == null ? '' : String(modelValue)"
    :disabled="disabled"
    @update:model-value="(v: string) => emit('update:modelValue', v)"
    @invalid="onCronInvalid"
  />
  <div v-if="isCronField && cronError" class="field-error" data-testid="cron-field-error">{{ cronError }}</div>

  <!-- 地区级联（ItemType=area/area1~4）：按层级渲染多级下拉，提交最后一级编号 -->
  <div v-else-if="wt === 'area'" class="field-area">
    <t-select
      v-for="(levelOptions, level) in areaOptions"
      :key="level"
      :value="areaPath[level] ?? ''"
      :options="levelOptions.map((opt) => ({ label: opt.name, value: opt.id }))"
      clearable
      :disabled="disabled"
      style="width: 100%; margin-bottom: 4px"
      :placeholder="level === 0 ? $t('请选择省份') : $t('请选择下级')"
      @change="(v: any) => onAreaChange(level, v)"
    />
  </div>

  <!-- 时长（ItemType=TimeSpan）：时:分:秒，对外仍是原始存储值 -->
  <div v-else-if="wt === 'timeSpan'" class="field-timespan">
    <t-input-number
      v-for="(part, index) in spanPartsList"
      :key="index"
      :value="part.value"
      :min="0"
      :max="part.max"
      :decimal-places="part.precision"
      :placeholder="part.placeholder"
      :disabled="disabled"
      theme="normal"
      style="width: 88px"
      @change="(v: any) => onSpanChange(index, v)"
    />
  </div>

  <t-switch v-else-if="wt === 'switch'" :value="!!modelValue" :disabled="disabled" @change="(v: any) => emit('update:modelValue', v)" />

  <!-- 树选择：字段通过 props.treeOptions 下发层级数据 -->
  <t-tree-select
    v-else-if="treeOptions.length"
    :value="modelValue"
    :data="treeOptions"
    :disabled="disabled"
    clearable
    filterable
    :multiple="isMulti"
    style="width: 100%"
    :placeholder="$t('请选择{0}', label)"
    @change="(v: any) => emit('update:modelValue', v)"
  />

  <t-select
    v-else-if="isSelect"
    :value="selectValue"
    :multiple="isMulti"
    :disabled="disabled"
    clearable
    filterable
    style="width: 100%"
    :placeholder="$t('请选择{0}', label)"
    @change="(v: any) => emit('update:modelValue', normalizeSelectOut(v))"
  >
    <t-option v-for="opt in options" :key="opt.value" :value="opt.value" :label="opt.label" />
  </t-select>

  <t-input-number
    v-else-if="wt === 'number' || wt === 'mapInput'"
    :value="toNumber(modelValue)"
    :decimal-places="wt === 'number' ? precisionOf : 0"
    :disabled="disabled"
    :placeholder="$t('请输入{0}', label)"
    theme="normal"
    style="width: 100%"
    @change="(v: any) => emit('update:modelValue', v ?? '')"
  />

  <t-date-picker
    v-else-if="wt === 'datetime'"
    :value="modelValue"
    enable-time-picker
    clearable
    :disabled="disabled"
    value-type="YYYY-MM-DD HH:mm:ss"
    style="width: 100%"
    :placeholder="$t('请选择{0}', label)"
    @change="(v: any) => emit('update:modelValue', v ?? '')"
  />

  <t-date-picker
    v-else-if="wt === 'date'"
    :value="modelValue"
    clearable
    :disabled="disabled"
    value-type="YYYY-MM-DD"
    style="width: 100%"
    :placeholder="$t('请选择{0}', label)"
    @change="(v: any) => emit('update:modelValue', v ?? '')"
  />

  <t-time-picker
    v-else-if="wt === 'time'"
    :value="modelValue"
    clearable
    :disabled="disabled"
    style="width: 100%"
    :placeholder="$t('请选择{0}', label)"
    @change="(v: any) => emit('update:modelValue', v ?? '')"
  />

  <t-color-picker
    v-else-if="wt === 'color'"
    :value="String(modelValue ?? '')"
    :disabled="disabled"
    format="HEX"
    style="width: 100%"
    @change="(v: string) => emit('update:modelValue', v)"
  />

  <t-select
    v-else-if="wt === 'icon'"
    :value="modelValue ?? ''"
    :disabled="disabled"
    clearable
    filterable
    style="width: 100%"
    :placeholder="$t('请选择图标')"
    @change="(v: any) => emit('update:modelValue', v ?? '')"
  >
    <t-option v-for="name in iconOptions()" :key="name" :value="name" :label="name">
      <span class="field-icon-option">
        <component :is="resolveIconComponent(name)" v-if="resolveIconComponent(name)" />
        <span>{{ name }}</span>
      </span>
    </t-option>
  </t-select>

  <!-- Markdown：编辑 / 预览 -->
  <div v-else-if="wt === 'markdown'" class="field-editor">
    <t-radio-group v-model="editorMode" variant="default-filled" size="small" class="editor-tabs">
      <t-radio-button value="edit">{{ $t('编辑') }}</t-radio-button>
      <t-radio-button value="preview">{{ $t('预览') }}</t-radio-button>
    </t-radio-group>
    <t-textarea
      v-if="editorMode === 'edit'"
      :value="modelValue ?? ''"
      :disabled="disabled"
      :autosize="{ minRows: 4 }"
      :placeholder="$t('支持 Markdown，# 标题、**粗体**、- 列表、```代码块```')"
      @change="(v: any) => emit('update:modelValue', v)"
    />
    <div v-else class="editor-preview" v-html="renderAiMarkdown(String(modelValue ?? ''))"></div>
  </div>

  <!-- 富文本：文本编辑 + 安全预览 -->
  <div v-else-if="wt === 'html'" class="field-editor">
    <t-radio-group v-model="editorMode" variant="default-filled" size="small" class="editor-tabs">
      <t-radio-button value="edit">HTML</t-radio-button>
      <t-radio-button value="preview">{{ $t('预览') }}</t-radio-button>
    </t-radio-group>
    <t-textarea
      v-if="editorMode === 'edit'"
      :value="modelValue ?? ''"
      :disabled="disabled"
      :autosize="{ minRows: 4 }"
      :placeholder="$t('请输入 HTML 片段，预览会过滤脚本与事件属性')"
      @change="(v: any) => emit('update:modelValue', v)"
    />
    <div v-else class="editor-preview" v-html="sanitizeHtml(modelValue)"></div>
  </div>

  <!-- Json：编辑 / 格式化 -->
  <div v-else-if="wt === 'json'" class="field-editor">
    <t-textarea
      :value="modelValue ?? ''"
      :disabled="disabled"
      :autosize="{ minRows: 4 }"
      :placeholder="$t('请输入合法 JSON')"
      @change="(v: any) => emit('update:modelValue', v)"
    />
    <t-space class="editor-actions">
      <t-link theme="primary" @click="formatJson">{{ $t('格式化') }}</t-link>
      <t-link theme="primary" @click="compactJson">{{ $t('压缩') }}</t-link>
      <span v-if="jsonError" class="field-json-error">{{ jsonError }}</span>
    </t-space>
  </div>

  <!-- 图片：预览 + 上传 + 删除 -->
  <div v-else-if="wt === 'image'" class="field-media">
    <img v-if="modelValue" :src="String(modelValue)" alt="" class="field-image__preview" />
    <div class="field-media__body">
      <t-input :value="modelValue ?? ''" :disabled="disabled" :placeholder="$t('图片地址')" @change="(v: any) => emit('update:modelValue', v)" />
      <div class="field-media__actions">
        <t-button v-if="canUpload" variant="outline" size="small" :loading="uploading" @click="chooseFile">{{ $t('上传') }}</t-button>
        <t-link v-if="modelValue" :href="String(modelValue)" target="_blank" rel="noopener noreferrer">{{ $t('打开') }}</t-link>
        <t-link v-if="modelValue && !disabled" theme="danger" @click="emit('update:modelValue', '')">{{ $t('删除') }}</t-link>
        <span class="field-upload-hint">{{ uploadHint }}</span>
      </div>
    </div>
  </div>

  <!-- 附件：下载 / 上传 / 删除 -->
  <div v-else-if="wt === 'file'" class="field-media">
    <div class="field-media__body">
      <t-input :value="modelValue ?? ''" :disabled="disabled" :placeholder="$t('附件地址')" @change="(v: any) => emit('update:modelValue', v)" />
      <div class="field-media__actions">
        <t-button v-if="canUpload" variant="outline" size="small" :loading="uploading" @click="chooseFile">{{ $t('上传') }}</t-button>
        <t-link v-if="modelValue" :href="String(modelValue)" target="_blank" rel="noopener noreferrer">{{ $t('下载') }}</t-link>
        <t-link v-if="modelValue && !disabled" theme="danger" @click="emit('update:modelValue', '')">{{ $t('删除') }}</t-link>
        <span class="field-upload-hint">{{ uploadHint }}</span>
      </div>
    </div>
  </div>

  <span v-else-if="wt === 'readonly'" class="field-readonly">{{ modelValue ?? '-' }}</span>

  <t-textarea
    v-else-if="isTextarea"
    :value="modelValue ?? ''"
    :disabled="disabled"
    :placeholder="$t('请输入{0}', label)"
    :autosize="{ minRows: 3 }"
    @change="(v: any) => emit('update:modelValue', v)"
  />

  <t-input
    v-else-if="wt === 'password'"
    type="password"
    :value="modelValue ?? ''"
    :disabled="disabled"
    :placeholder="$t('请输入{0}', label)"
    @change="(v: any) => emit('update:modelValue', v)"
  />

  <t-input
    v-else
    :value="modelValue ?? ''"
    :type="inputType"
    :disabled="disabled"
    :placeholder="$t('请输入{0}', label)"
    @change="(v: any) => emit('update:modelValue', v)"
  />

  <input ref="fileInput" type="file" class="hidden-input" :accept="accept" @change="onFileChange" />
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import type { AreaOption, DataField, TimeSpanParts, TimeSpanUnit } from '@newlifex/cube';import {
  createAreaCascade,
  joinTimeSpan,
  resolveWidget,
  splitTimeSpan,
  timeSpanUnitOfDescription,
} from '@newlifex/cube';
import { api } from '@/api';
import CronEditor from '@/components/CronEditor.vue';
import { validateCron } from '@/utils/cron';
import { translate } from '@/utils/i18n';
import { renderAiMarkdown } from '@/utils/aiMarkdown';
import { resolveIconComponent } from '@/utils/icons';
import { iconOptions } from '@/utils/icons';
import { createLovLoader, type LovOption } from '@/utils/lov';
import { sanitizeHtml, validateUpload } from '@/utils/sanitize';

const props = defineProps<{
  field: DataField;
  modelValue: any;
  disabled?: boolean;
  /** 实体路径（上传接口使用） */
  uploadType?: string;
  /** 主记录主键（编辑时关联附件） */
  recordId?: number | string;
  /** 级联父字段当前值（当前控件未使用，保留统一接口） */
  parentValue?: unknown;
}>();
const emit = defineEmits<{ 'update:modelValue': [v: any] }>();

const mapping = computed(() => resolveWidget(props.field));
const wt = computed(() => mapping.value.widget);
const label = computed(() => props.field.displayName || props.field.name);

/** 是否 Cron 字段（后端 `itemType=cron`）：走专用编辑器而非纯文本框 */
const isCronField = computed(() => String(props.field?.itemType ?? '').trim().toLowerCase() === 'cron');
/** Cron 表达式当前是否非法（编辑器校验反馈，供外层提示） */
const cronInvalid = ref(false);

/**
 * Cron 编辑器校验反馈：非法时标记，并同步给父级字段状态。
 *
 * @param value 是否非法
 */
function onCronInvalid(value: boolean) {
  cronInvalid.value = value;
}

/** Cron 字段的即时校验文案（非法表达式在字段下方提示，提交时由表单校验阻断） */
const cronError = computed(() => {
  if (!isCronField.value || props.disabled) return '';
  const text = String(props.modelValue ?? '').trim();
  if (!text) return '';
  const result = validateCron(text);
  if (result === 'incomplete') return translate('表达式需要 6 段：秒 分 时 日 月 周');
  if (result === 'invalid') return translate('存在超出取值范围的段，请检查后重试');
  return '';
});
const editorMode = ref<'edit' | 'preview'>('edit');
const jsonError = ref('');

const isSelect = computed(() => ['select', 'lov', 'lovMulti', 'mapSelect'].includes(wt.value));
const isMulti = computed(() => wt.value === 'lovMulti' || !!mapping.value.props?.multiple);
const isTextarea = computed(() => ['textarea', 'code'].includes(wt.value));
const treeOptions = computed(() => {
  const raw = props.field.props?.treeOptions;
  return Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : [];
});

const inputType = computed(() => {
  switch (wt.value) {
    case 'email':
      return 'email';
    case 'phone':
      return 'tel';
    case 'url':
      return 'url';
    default:
      return 'text';
  }
});

const precisionOf = computed(() => Number(mapping.value.props?.precision ?? props.field.scale ?? 0) || 0);

// ── 上传（图片 / 附件） ──
const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const canUpload = computed(() => (wt.value === 'image' || wt.value === 'file') && !!props.uploadType && !props.disabled);
const accept = computed(() => {
  const custom = props.field.props?.accept;
  if (typeof custom === 'string' && custom) return custom;
  return wt.value === 'image' ? 'image/*' : '';
});
const uploadHint = computed(() => {
  const maxMb = Number(props.field.props?.maxSizeMb ?? 10) || 10;
  const type = wt.value === 'image' ? '图片' : '附件';
  return `${type}不超过 ${maxMb} MB${accept.value ? `，支持 ${accept.value}` : ''}`;
});

function chooseFile() {
  fileInput.value?.click();
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || !props.uploadType) return;
  const ruleError = validateUpload(file, { accept: accept.value, maxSizeMb: Number(props.field.props?.maxSizeMb ?? 10) });
  if (ruleError) {
    MessagePlugin.warning(ruleError);
    return;
  }
  uploading.value = true;
  try {
    const res = await api.page.uploadFile(props.uploadType, file, {
      id: Number(props.recordId ?? 0) || 0,
      title: label.value,
    });
    const path = res.data?.filePath;
    if (path) emit('update:modelValue', String(path));
    else MessagePlugin.error(res.message || '上传失败');
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '上传失败');
  } finally {
    uploading.value = false;
  }
}

function toNumber(v: any): number | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

const options = computed(() => {
  const ds = (mapping.value.props?.dataSource ?? props.field.dataSource) as Record<string, string> | undefined;
  if (ds && Object.keys(ds).length > 0) return Object.entries(ds).map(([value, text]) => ({ value, label: text }));
  return lovOptions.value;
});

// ── 值集（LOV）：无本地字典时按 lovCode 异步加载 ──
const lovLoader = createLovLoader(api.client as never);
const lovOptions = ref<LovOption[]>([]);

watch(
  [() => props.field.name, () => props.field.lovCode, wt],
  () => {
    lovOptions.value = [];
    const ds = (mapping.value.props?.dataSource ?? props.field.dataSource) as Record<string, string> | undefined;
    if (ds && Object.keys(ds).length > 0) return;
    if (!isSelect.value || !props.field.lovCode) return;
    void lovLoader
      .load(props.field)
      .then((list) => {
        lovOptions.value = list;
      })
      .catch(() => {
        lovOptions.value = [];
      });
  },
  { immediate: true },
);

function toMultiArray(v: any): string[] {
  if (v == null || v === '') return [];
  if (Array.isArray(v)) return v.map(String);
  const text = String(v).trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    /* 非 JSON，按逗号串处理 */
  }
  return text.split(',').filter(Boolean);
}

const selectValue = computed(() => (isMulti.value ? toMultiArray(props.modelValue) : (props.modelValue ?? '')));

function normalizeSelectOut(v: any): any {
  if (!isMulti.value) return v ?? '';
  const array = Array.isArray(v) ? v : toMultiArray(v);
  return array.join(',');
}

// ── 时长 ──
const spanUnit = computed<TimeSpanUnit>(
  () => (mapping.value.props?.unit as TimeSpanUnit) ?? timeSpanUnitOfDescription(props.field.description),
);
const spanParts = ref<TimeSpanParts>(splitTimeSpan(props.modelValue, spanUnit.value));
watch(
  () => props.modelValue,
  (v) => {
    spanParts.value = splitTimeSpan(v, spanUnit.value);
  },
);

const spanPartsList = computed(() => [
  { value: spanParts.value.hours, max: undefined, precision: 0, placeholder: '时' },
  { value: spanParts.value.minutes, max: 59, precision: 0, placeholder: '分' },
  { value: spanParts.value.seconds, max: 59, precision: spanUnit.value === 'milliseconds' ? 3 : 0, placeholder: '秒' },
]);

const SPAN_KEYS: (keyof TimeSpanParts)[] = ['hours', 'minutes', 'seconds'];

function onSpanChange(index: number, v: any) {
  const next = { ...spanParts.value, [SPAN_KEYS[index]]: Number(v ?? 0) || 0 };
  spanParts.value = next;
  emit('update:modelValue', joinTimeSpan(next, spanUnit.value));
}

// ── Json 格式化 ──
function formatJson() {
  jsonError.value = '';
  try {
    const text = String(props.modelValue ?? '').trim();
    if (!text) return;
    const parsed = JSON.parse(text);
    emit('update:modelValue', JSON.stringify(parsed, null, 2));
  } catch (ex) {
    jsonError.value = ex instanceof Error ? ex.message : '不是合法 JSON';
  }
}

function compactJson() {
  jsonError.value = '';
  try {
    const text = String(props.modelValue ?? '').trim();
    if (!text) return;
    emit('update:modelValue', JSON.stringify(JSON.parse(text)));
  } catch (ex) {
    jsonError.value = ex instanceof Error ? ex.message : '不是合法 JSON';
  }
}

// ── 地区级联 ──
const areaOptions = ref<AreaOption[][]>([]);
const areaPath = ref<number[]>([]);
let areaCascade: ReturnType<typeof createAreaCascade> | null = null;

function applyArea(state: { options: AreaOption[][]; path: number[] }) {
  areaOptions.value = state.options;
  areaPath.value = state.path;
}

async function initArea(value: any) {
  areaCascade ??= createAreaCascade(api.area, Number(mapping.value.props?.areaLevel ?? 3) || 3);
  applyArea(await areaCascade.init(toNumber(value) ?? 0));
}

async function onAreaChange(level: number, v: any) {
  if (!areaCascade) return;
  const state = await areaCascade.selectLevel(level, v === '' || v == null ? null : Number(v));
  applyArea(state);
  emit('update:modelValue', state.value ?? '');
}

onMounted(() => {
  if (wt.value === 'area') void initArea(props.modelValue);
});

watch(
  () => props.modelValue,
  (v) => {
    if (wt.value !== 'area' || !areaCascade) return;
    const current = areaCascade.snapshot.value;
    if (Number(v ?? 0) !== Number(current ?? 0)) void initArea(v);
  },
);
</script>

<style scoped>
.field-timespan {
  display: flex;
  gap: 6px;
}

.field-readonly {
  color: var(--td-text-color-secondary);
}

.field-media {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
}

.field-media__body {
  flex: 1;
  min-width: 0;
}

.field-media__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  flex-wrap: wrap;
}

.field-upload-hint {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}

.field-image__preview {
  max-width: 72px;
  max-height: 72px;
  border-radius: var(--td-radius-default, 3px);
  border: 1px solid var(--td-component-border);
  object-fit: contain;
}

.field-editor {
  width: 100%;
}

.editor-tabs {
  margin-bottom: 6px;
}

.editor-preview {
  min-height: 80px;
  max-height: 280px;
  overflow: auto;
  padding: 8px 12px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-bg-color-container);
  font-size: 13px;
  line-height: 1.6;
  word-break: break-word;
}

.editor-actions {
  margin-top: 4px;
}

.field-json-error {
  font-size: 12px;
  color: var(--td-error-color);
}

.field-icon-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.hidden-input {
  display: none;
}
</style>

