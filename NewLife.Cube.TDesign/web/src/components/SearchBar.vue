<template>
  <t-card v-if="fields.length" class="search-bar" :bordered="false">
    <t-form :data="model" layout="inline" label-width="auto" @submit="emit('search')">
      <t-form-item v-for="field in fields" :key="field.name" :label="field.displayName || field.name">
        <!-- 关键字 -->
        <t-input
          v-if="isKeywordField(field)"
          :value="textValue(field.name)"
          placeholder="请输入关键字"
          clearable
          class="search-keyword"
          @change="(v: any) => setValue(field.name, v)"
          @enter="emit('search')"
        />

        <!-- 日期区间 -->
        <t-date-range-picker
          v-else-if="isRangeField(field) && isDateField(field)"
          :value="rangeValue(field) ?? []"
          clearable
          style="width: 260px"
          @change="(v: any) => setRange(field, v)"
        />

        <!-- 数值/文本区间 -->
        <div v-else-if="isRangeField(field)" class="range-group">
          <t-input
            :value="textValue(field.name)"
            placeholder="开始"
            style="width: 110px"
            @change="(v: any) => setValue(field.name, v)"
          />
          <span class="range-sep">~</span>
          <t-input
            :value="textValue(field.end)"
            placeholder="结束"
            style="width: 110px"
            @change="(v: any) => setValue(field.end, v)"
          />
        </div>

        <!-- 枚举 / 布尔 -->
        <t-select
          v-else-if="hasOptions(field)"
          :value="(model[field.name] as any) ?? undefined"
          clearable
          :placeholder="searchPlaceholder(field)"
          style="width: 160px"
          @change="(v: any) => setValue(field.name, v ?? '')"
        >
          <t-option v-for="opt in optionsOf(field)" :key="String(opt.value)" :value="opt.value as any" :label="opt.label" />
        </t-select>

        <!-- 其它文本 -->
        <t-input
          v-else
          :value="textValue(field.name)"
          :placeholder="searchPlaceholder(field)"
          clearable
          style="width: 180px"
          @change="(v: any) => setValue(field.name, v)"
          @enter="emit('search')"
        />
      </t-form-item>

      <t-form-item>
        <t-space>
          <t-button theme="primary" :loading="loading" @click="emit('search')">
            <template #icon><search-icon /></template>
            搜索
          </t-button>
          <t-button variant="outline" @click="emit('reset')">重置</t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-card>
</template>

<script setup lang="ts">
import { SearchIcon } from 'tdesign-icons-vue-next';
import type { DataField } from '@newlifex/cube';
import { isKeywordField, isRangeField, searchPlaceholder } from '@/utils/search';

defineProps<{
  fields: DataField[];
  loading?: boolean;
}>();

const model = defineModel<Record<string, unknown>>({ required: true });

const emit = defineEmits<{
  (e: 'search'): void;
  (e: 'reset'): void;
}>();

function textValue(key: string): string {
  const value = model.value[key];
  return value === null || value === undefined ? '' : String(value);
}

function setValue(key: string, value: unknown) {
  model.value[key] = value;
}

function isDateField(field: DataField): boolean {
  const type = (field.typeName ?? '').toLowerCase();
  return type === 'datetime' || type === 'date' || type === 'datetimeoffset';
}

function hasOptions(field: DataField): boolean {
  return (field.dataSource && Object.keys(field.dataSource).length > 0) || field.typeName === 'Boolean';
}

function optionsOf(field: DataField): Array<{ value: unknown; label: string }> {
  if (field.typeName === 'Boolean' && (!field.dataSource || !Object.keys(field.dataSource).length)) {
    return [
      { value: true, label: '是' },
      { value: false, label: '否' },
    ];
  }
  return Object.entries(field.dataSource ?? {}).map(([value, label]) => ({ value, label: String(label) }));
}

function rangeValue(field: DataField & { end: string }): string[] | undefined {
  const start = model.value[field.name];
  const end = model.value[field.end];
  if (!start && !end) return undefined;
  return [String(start ?? ''), String(end ?? '')];
}

function setRange(field: DataField & { end: string }, value: unknown) {
  const pair = Array.isArray(value) ? value : [];
  model.value[field.name] = pair[0] ?? '';
  model.value[field.end] = pair[1] ?? '';
}
</script>

<style scoped>
.search-bar {
  margin-bottom: 16px;
}
.search-keyword {
  width: 220px;
}
.range-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.range-sep {
  color: var(--td-text-color-placeholder);
}
</style>
