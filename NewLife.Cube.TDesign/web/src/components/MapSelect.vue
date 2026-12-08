<!--
  关联表远程模糊选择（SPA-20r）。
  外键搜索项不得渲染成「最小值/最大值」数字区间：
  - 关联表不大时后端下发 dataSource，界面用下拉；
  - 关联表很大（用户、海量租户）时无 dataSource，但有 mapProvider，这里按关键字远程检索：
    用户走 `/Cube/UserSearch?key=`，其它实体走 `/api/{entity}?q=` 取前 20 条，显示 mapProvider.display。
  提交的是关联键而不是显示名。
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

/** 首次打开时的空关键字仍需带上限参数 */
const EMPTY_KEYWORD = '';

interface Option {
  value: number | string;
  label: string;
}

const props = withDefaults(
  defineProps<{
    modelValue?: number | string | null;
    provider: MapProviderMeta;
    placeholder?: string;
    disabled?: boolean;
  }>(),
  { modelValue: undefined, placeholder: '', disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: number | string | undefined];
}>();

const options = ref<Option[]>([]);
const loading = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

/** 当前值归一为数值/字符串关联键 */
function currentValue(): number | string | undefined {
  const value = props.modelValue;
  if (value === undefined || value === null || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) && String(value).trim() !== '' ? num : String(value);
}

/** 从响应中取出数据行（兼容 ApiResponse 包装与直接数组） */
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
      ? { key: keyword || EMPTY_KEYWORD }
      : { q: keyword || undefined, pageIndex: 1, pageSize: SEARCH_LIMIT, page: 1 };
    const res = await api.client.get(path, { params });
    if (current !== seq) return;
    const list = rowsOf(res)
      .map((row) => mapProviderOption(row, props.provider))
      .filter((item): item is Option => item != null)
      .slice(0, SEARCH_LIMIT);

    const selectedId = currentValue();
    const selected = options.value.find((item) => String(item.value) === String(selectedId));
    if (selected && !list.some((item) => String(item.value) === String(selected.value))) list.unshift(selected);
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

/** 提交关联键（整型以数字提交，避免后端反序列化失败） */
function onChange(value: unknown): void {
  if (value === undefined || value === null || value === '') {
    emit('update:modelValue', undefined);
    return;
  }
  const num = Number(value);
  emit('update:modelValue', Number.isFinite(num) && String(value).trim() !== '' ? num : (value as string));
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

// 外部回填关联键（如编辑回显）时，把当前值补进选项，避免下拉显示空白
watch(
  () => props.modelValue,
  (value) => {
    if (value === undefined || value === null || value === '') return;
    if (options.value.some((item) => String(item.value) === String(value))) return;
    options.value = [{ value: currentValue() as number | string, label: `#${value}` }, ...options.value];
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
