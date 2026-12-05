<script setup lang="ts">
/**
 * 远程用户模糊选择
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch` 取前 20 条建议，提交用户编号。
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '@/api';
import { translate } from '@/utils/i18n';

/** 用户搜索建议 */
interface UserOption {
  value: number;
  label: string;
}

const props = withDefaults(
  defineProps<{
    modelValue?: number | string | null;
    placeholder?: string;
    disabled?: boolean;
  }>(),
  { modelValue: undefined, placeholder: '', disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: number | undefined];
}>();

const options = ref<UserOption[]>([]);
const loading = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

/** 当前值归一为数字编号 */
function currentValue(): number | undefined {
  const value = Number(props.modelValue);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** 用户行 → 选项；名称优先昵称，附带代码便于区分同名 */
function toOption(row: Record<string, unknown>): UserOption | null {
  const id = Number(row.id ?? row.Id ?? 0);
  if (!id) return null;
  const name = String(row.displayName ?? row.DisplayName ?? row.name ?? row.Name ?? row.code ?? row.Code ?? '');
  const code = String(row.code ?? row.Code ?? '');
  return { value: id, label: name && code && name !== code ? `${name}（${code}）` : name || code || `#${id}` };
}

async function load(keyword: string): Promise<void> {
  const current = ++seq;
  loading.value = true;
  try {
    const res = await api.client.get('/Cube/UserSearch', { params: { key: keyword || undefined } });
    if (current !== seq) return;
    const rows = (res.data?.data ?? []) as Array<Record<string, unknown>>;
    const list = rows.map(toOption).filter((item): item is UserOption => item != null);
    // 搜索结果可能不含当前选中用户，保留原选项避免回显变成编号
    const selectedId = currentValue();
    const selected = options.value.find((item) => item.value === selectedId);
    if (selected && !list.some((item) => item.value === selected.value)) list.unshift(selected);
    options.value = list;
  } catch {
    if (current === seq) options.value = [];
  } finally {
    if (current === seq) loading.value = false;
  }
}

/** 输入防抖，避免每个字符都打后端 */
function onSearch(keyword: string): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void load((keyword ?? '').trim()), 300);
}

watch(
  () => props.modelValue,
  (value) => {
    const id = Number(value);
    if (!Number.isFinite(id) || id <= 0) return;
    if (options.value.some((item) => item.value === id)) return;
    options.value = [{ value: id, label: `#${id}` }, ...options.value];
    void load('');
  },
);

onMounted(() => void load(''));

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <t-select
    :value="currentValue()"
    :options="options"
    :loading="loading"
    :disabled="disabled"
    :placeholder="placeholder || translate('请输入用户名')"
    filterable
    clearable
    :filter="() => true"
    class="search-select"
    @search="onSearch"
    @change="(v: any) => emit('update:modelValue', v == null || v === '' ? undefined : Number(v))"
  />
</template>
