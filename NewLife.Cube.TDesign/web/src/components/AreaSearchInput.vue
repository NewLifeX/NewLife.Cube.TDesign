<!--
  地区搜索：按层级渲染多级下拉，值取最后一级编号。
  与表单地区控件共用 AreaCascade，区别是搜索场景允许逐级清空并提交空值。
-->
<template>
  <div class="area-search">
    <t-select
      v-for="(levelOptions, level) in options"
      :key="level"
      :value="path[level] ?? ''"
      :options="levelOptions.map((opt) => ({ label: opt.name, value: opt.id }))"
      clearable
      size="small"
      class="area-level"
      :placeholder="level === 0 ? '省' : level === 1 ? '市' : level === 2 ? '区' : '街道'"
      @change="(v: any) => onSelect(level, v)"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { createAreaCascade, type AreaOption } from '@newlifex/cube';
import { api } from '@/api';

const props = defineProps<{
  modelValue?: unknown;
  level?: number;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: number | ''] }>();

const options = ref<AreaOption[][]>([]);
const path = ref<number[]>([]);
let cascade: ReturnType<typeof createAreaCascade> | null = null;

async function init(value: unknown) {
  cascade ??= createAreaCascade(api.area, Number(props.level ?? 3) || 3);
  const state = await cascade.init(Number(value ?? 0) || 0);
  options.value = state.options;
  path.value = state.path;
}

async function onSelect(level: number, value: unknown) {
  if (!cascade) return;
  const state = await cascade.selectLevel(level, value === '' || value == null ? null : Number(value));
  options.value = state.options;
  path.value = state.path;
  emit('update:modelValue', (state.value ?? '') as number | '');
}

onMounted(() => void init(props.modelValue));

watch(
  () => props.modelValue,
  (value) => {
    if (!cascade) return;
    const current = cascade.snapshot.value;
    if (Number(value ?? 0) !== Number(current ?? 0)) void init(value);
  },
);
</script>

<style scoped>
.area-search {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.area-level {
  width: 110px;
}
</style>
