<!--
  关联表远程模糊搜索（SPA-20r）。
  外键搜索项不得渲染成「最小值/最大值」数字区间：
  - 关联表不大时后端下发 dataSource，界面用下拉（在 SearchBar 内处理）；
  - 关联表很大（用户、海量租户）时无 dataSource，但有 mapProvider，这里按关键字远程检索：
    用户走 `/Cube/UserSearch?key=`，其它实体走 `/api/Admin/{entity}?q=` 取前 20 条，显示 mapProvider.display。

  搜索列的过滤参数就是关联键字段名（如 UserName / TenantName），后端按它做模糊匹配，
  因此提交的是**显示名**而不是主键编号：提交编号只会变成精确等值，查不到任何行。
-->
<template>
  <t-select
    :value="currentValue()"
    :options="options"
    :loading="loading"
    :disabled="disabled"
    :placeholder="placeholder || $t('输入关键字搜索')"
    filterable
    clearable
    :filter="() => true"
    class="map-select"
    data-testid="map-select"
    @search="onSearch"
    @change="onChange"
  />
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '@/api';
import {
  isUserProvider,
  mapProviderOption,
  providerSearchPath,
  type MapProviderMeta,
} from '@/utils/fieldMeta';

/** 远程检索返回条数上限 */
const SEARCH_LIMIT = 20;

interface Option {
  value: string;
  label: string;
}

const props = withDefaults(
  defineProps<{
    /** 当前搜索值（显示名） */
    modelValue?: string | null;
    /** 当前值的显示名（编辑/回显时由父组件提供，避免只剩编号） */
    displayLabel?: string | null;
    provider: MapProviderMeta;
    placeholder?: string;
    disabled?: boolean;
  }>(),
  { modelValue: '', displayLabel: '', placeholder: '', disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: string | undefined];
}>();

const options = ref<Option[]>([]);
const loading = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;
/** 已选但不在当前搜索结果里的显示名 */
const selectedLabel = ref('');

/** 当前值归一为字符串 */
function currentValue(): string | undefined {
  const value = props.modelValue;
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  return String(value);
}

/** 外部回填时登记显示名：当前值不在候选中时，下拉仍显示可读文本 */
watch(
  () => [props.modelValue, props.displayLabel] as const,
  ([value, label]) => {
    if (value === undefined || value === null || String(value).trim() === '') {
      selectedLabel.value = '';
      return;
    }
    selectedLabel.value = String(label ?? '').trim() || String(value);
  },
  { immediate: true },
);

/** 从响应中取出数据行（请求层已解包：res 自身就是 { code, data, page }，data 为数组） */
function rowsOf(res: unknown): Array<Record<string, unknown>> {
  const body = res as { data?: unknown } | undefined;
  const data = body?.data;
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  const nested = (data as { items?: unknown } | undefined)?.items;
  if (Array.isArray(nested)) return nested as Array<Record<string, unknown>>;
  return [];
}

/**
 * 按关键字检索候选，保留当前选中项避免回显变成编号。
 *
 * @param keyword 关键字
 */
async function load(keyword: string): Promise<void> {
  const entity = props.provider?.entity;
  if (!entity) {
    options.value = [];
    return;
  }
  const current = ++seq;
  loading.value = true;
  try {
    const path = providerSearchPath(props.provider);
    // 用户接口用 key，其余实体列表用 q；两者都带前 20 条限制
    const params: Record<string, unknown> = isUserProvider(props.provider)
      ? { key: keyword || undefined }
      : { q: keyword || undefined, pageIndex: 1, pageSize: SEARCH_LIMIT };
    const res = await api.client.get(path, { params });
    if (current !== seq) return;
    const list = rowsOf(res)
      .map((row) => mapProviderOption(row, props.provider))
      .filter((item): item is Option => item != null)
      .map((item) => ({ value: String(item.value), label: item.label }))
      .slice(0, SEARCH_LIMIT);

    const selected = currentValue();
    if (selected && !list.some((item) => item.value === selected)) {
      list.unshift({ value: selected, label: selectedLabel.value || selected });
    }
    options.value = list;
  } catch {
    if (current === seq) options.value = [];
  } finally {
    if (current === seq) loading.value = false;
  }
}

/**
 * 输入防抖，避免每个字符都打后端。
 *
 * @param keyword 关键字
 */
function onSearch(keyword: string): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void load((keyword ?? '').trim()), 300);
}

/** 提交显示名（关联键字段的模糊匹配值） */
function onChange(value: unknown): void {
  const text = String(value ?? '').trim();
  if (!text) {
    emit('update:modelValue', undefined);
    return;
  }
  selectedLabel.value = text;
  emit('update:modelValue', text);
}

onMounted(() => void load(''));

// 同一组件复用于不同字段时（换了关联实体）重新拉取候选
watch(
  () => props.provider?.entity,
  () => {
    options.value = [];
    void load('');
  },
);

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<style scoped>
.map-select {
  min-width: 180px;
}
</style>
