<!--
  查询区：覆盖关键字、布尔、枚举单选/多选、数据源单选/多选、LOV、日期/时间区间、
  数值区间、时长区间、地区级联与文本；条件多于 4 项时折叠，支持重置。
-->
<template>
  <t-card v-if="fields.length" class="search-bar" :bordered="false">
    <t-form :data="model" layout="inline" label-width="auto" @submit="emit('search')">
      <t-form-item v-for="field in visibleFields" :key="field.name" :label="$t(field.displayName || field.name)">
        <!-- 用户等大基数关联：远程模糊选择，提交用户编号（优先于 mapProvider 分支） -->
        <UserSearchSelect
          v-if="isUserField(field) || (isRemoteMapSearchField(field) && isUserEntity(mapProviderOf(field)))"
          :model-value="model[field.name] as any"
          :placeholder="$t('请输入用户名')"
          @update:model-value="(v: any) => setValue(field.name, v)"
        />

        <!-- 外键（mapProvider 且无数据源）：远程模糊搜索，提交关联键，不退化成数字区间 -->
        <MapSelect
          v-else-if="isRemoteMapSearchField(field) && mapProviderOf(field)"
          :model-value="model[field.name] as any"
          :provider="mapProviderOf(field)!"
          @update:model-value="(v: any) => setValue(field.name, v)"
        />

        <!-- 日期 / 时间区间：起止各一个选择器，避免范围选择器在时间模式下丢起始值 -->        <div v-else-if="isRangeField(field) && isDateSearchField(field)" class="range-group search-date">
          <t-date-picker
            :value="textValue(field.name) || undefined"
            :enable-time-picker="isDateTimeSearchField(field)"
            :value-type="isDateTimeSearchField(field) ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD'"
            clearable
            :placeholder="$t('开始')"
            class="range-date"
            @change="(v: any) => setValue(field.name, v ?? '')"
          />
          <span class="range-sep">~</span>
          <t-date-picker
            :value="textValue(field.end) || undefined"
            :enable-time-picker="isDateTimeSearchField(field)"
            :value-type="isDateTimeSearchField(field) ? 'YYYY-MM-DD HH:mm:ss' : 'YYYY-MM-DD'"
            clearable
            :placeholder="$t('结束')"
            class="range-date"
            @change="(v: any) => setValue(field.end, v ?? '')"
          />
        </div>

        <!-- 地区级联 -->
        <AreaSearchInput
          v-else-if="isAreaSearchField(field)"
          :model-value="model[field.name]"
          :level="areaLevel(field)"
          @update:model-value="(v) => setValue(field.name, v)"
        />

        <!-- 布尔：全部 / 是 / 否 -->
        <t-radio-group
          v-else-if="isBooleanSearchField(field)"
          :value="boolValue(field.name)"
          variant="default-filled"
          size="small"
          @change="(v: any) => setValue(field.name, v === '' ? '' : v === 'true')"
        >
          <t-radio-button value="">{{ $t('全部') }}</t-radio-button>
          <t-radio-button value="true">{{ $t('是') }}</t-radio-button>
          <t-radio-button value="false">{{ $t('否') }}</t-radio-button>
        </t-radio-group>

        <!-- 枚举 / 数据源 / LOV：单选或多选 -->
        <t-select
          v-else-if="hasOptions(field)"
          :value="selectValue(field)"
          :multiple="isMultiSearchField(field)"
          clearable
          filterable
          :placeholder="searchPlaceholder(field)"
          class="search-select"
          @change="(v: any) => setSelect(field, v)"
        >
          <t-option v-if="!isMultiSearchField(field)" value="" :label="$t('全部')" />
          <t-option v-for="opt in optionsOf(field)" :key="String(opt.value)" :value="opt.value as any" :label="opt.label" />
        </t-select>

        <!-- 数值 / 时长区间 -->
        <div v-else-if="isRangeField(field) && (isNumberSearchField(field) || isTimeSpanSearchField(field))" class="range-group">
          <t-input-number
            :value="numberValue(field.name)"
            :placeholder="isTimeSpanSearchField(field) ? '时长起' : '开始'"
            theme="normal"
            class="range-number"
            @change="(v: any) => setValue(field.name, v ?? '')"
          />
          <span class="range-sep">~</span>
          <t-input-number
            :value="numberValue(field.end)"
            :placeholder="isTimeSpanSearchField(field) ? '时长止' : '结束'"
            theme="normal"
            class="range-number"
            @change="(v: any) => setValue(field.end, v ?? '')"
          />
        </div>

        <!-- 文本区间 -->
        <div v-else-if="isRangeField(field)" class="range-group">
          <t-input :value="textValue(field.name)" :placeholder="$t('开始')" class="range-text" @change="(v: any) => setValue(field.name, v)" />
          <span class="range-sep">~</span>
          <t-input :value="textValue(field.end)" :placeholder="$t('结束')" class="range-text" @change="(v: any) => setValue(field.end, v)" />
        </div>

        <!-- 其它文本 -->
        <t-input
          v-else
          :value="textValue(field.name)"
          :placeholder="searchPlaceholder(field)"
          clearable
          class="search-input"
          @change="(v: any) => setValue(field.name, v)"
          @enter="emit('search')"
        />
      </t-form-item>

      <t-form-item class="search-actions">
        <t-space>
          <!-- 关键字是最后一个查询项：紧邻搜索按钮、无标签 -->
          <t-input
            v-if="keywordField"
            :value="textValue(keywordName)"
            :placeholder="$t('请输入关键字')"
            clearable
            class="search-keyword"
            @change="(v: any) => setValue(keywordName, v)"
            @enter="emit('search')"
          />
          <t-button theme="primary" :loading="loading" @click="emit('search')">
            <template #icon><search-icon /></template>
            {{ $t('查询') }}
          </t-button>
          <t-button variant="outline" @click="reset">{{ $t('重置') }}</t-button>
          <t-button v-if="fields.length > COLLAPSE_COUNT" variant="text" @click="expanded = !expanded">
            {{ expanded ? $t('收起') : `${$t('更多筛选')}${hiddenActiveCount ? ` (${hiddenActiveCount})` : ''}` }}
          </t-button>
        </t-space>
      </t-form-item>
    </t-form>
  </t-card>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import type { DataField } from '@newlifex/cube';
import { api } from '@/api';
import AreaSearchInput from '@/components/AreaSearchInput.vue';
import MapSelect from '@/components/MapSelect.vue';
import UserSearchSelect from '@/components/UserSearchSelect.vue';
import {
  isBareNumericSearchField,
  isRemoteMapSearchField,
  isUserProvider,
  mapProviderOf,
  type MapProviderMeta,
} from '@/utils/fieldMeta';
import { createLovLoader, optionsFromDataSource, type LovOption } from '@/utils/lov';
import {
  hasOptions,
  isAreaSearchField,
  isBooleanSearchField,
  isDateSearchField,
  isDateTimeSearchField,
  isKeywordField,
  isMultiSearchField,
  isNumberSearchField,
  isRangeField,
  isTimeSpanSearchField,
  isUserField,
  searchPlaceholder,
} from '@/utils/search';

const props = defineProps<{
  fields: DataField[];
  loading?: boolean;
}>();

const model = defineModel<Record<string, unknown>>({ required: true });

const emit = defineEmits<{
  (e: 'search'): void;
  (e: 'reset'): void;
}>();

const COLLAPSE_COUNT = 4;
const expanded = ref(false);
const lovLoader = createLovLoader(api.client as never);
const lovOptions = ref<Record<string, LovOption[]>>({});

/**
 * 渲染前的搜索项：全部字段（含关键字、含被隐藏的裸数值列）。
 * 构建请求参数仍使用原始字段列表，隐藏列的历史值不会被静默丢弃。
 */

/** 关键字查询项（kind=keyword）：最后一个查询项，紧邻搜索按钮且无标签 */
const keywordField = computed(() => props.fields.find((field) => isKeywordField(field)));
const keywordName = computed(() => keywordField.value?.name ?? 'q');
/**
 * 实际渲染的条件项：
 * - 无数据源、无映射的纯数值列按 SPA-20r 约定整项不渲染（避免退化成数字区间）；
 * - 其余保持原顺序。
 */
const conditionFields = computed(() =>
  props.fields.filter((field) => !isKeywordField(field) && !isBareNumericSearchField(field)),
);

const visibleFields = computed(() =>
  expanded.value || conditionFields.value.length <= COLLAPSE_COUNT
    ? conditionFields.value
    : conditionFields.value.slice(0, COLLAPSE_COUNT),
);
const hiddenActiveCount = computed(() =>
  conditionFields.value.slice(COLLAPSE_COUNT).filter((field) => !isEmpty(model.value[field.name])).length,
);

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

function textValue(key: string): string {
  const value = model.value[key];
  return value === null || value === undefined ? '' : String(value);
}

function numberValue(key: string): number | undefined {
  const value = model.value[key];
  if (value === null || value === undefined || value === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

function boolValue(key: string): string {
  const value = model.value[key];
  if (value === true || value === 'true') return 'true';
  if (value === false || value === 'false') return 'false';
  return '';
}

function multiValue(key: string): string[] {
  const value = model.value[key];
  if (Array.isArray(value)) return value.map(String);
  if (value === null || value === undefined || value === '') return [];
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function selectValue(field: DataField): unknown {
  return isMultiSearchField(field) ? multiValue(field.name) : (model.value[field.name] ?? '');
}

function setValue(key: string, value: unknown) {
  model.value[key] = value;
}

function setSelect(field: DataField, value: unknown) {
  if (isMultiSearchField(field)) {
    const array = Array.isArray(value) ? value : value === '' || value == null ? [] : [value];
    model.value[field.name] = array.map(String);
    return;
  }
  model.value[field.name] = value ?? '';
}

function optionsOf(field: DataField): Array<{ value: unknown; label: string }> {
  const local = optionsFromDataSource(field.dataSource);
  if (local.length) return local.map((item) => ({ value: item.value, label: item.label }));
  return (lovOptions.value[field.name] ?? []).map((item) => ({ value: item.value, label: item.label }));
}

function areaLevel(field: DataField): number {
  const itemType = (field.itemType ?? '').toLowerCase();
  const match = /^area([1-4])$/.exec(itemType);
  return match ? Number(match[1]) : 3;
}

/** 关联实体是否为用户（复用用户专用模糊检索接口） */
function isUserEntity(provider: MapProviderMeta | null): boolean {
  return isUserProvider(provider);
}

function reset() {
  for (const key of Object.keys(model.value)) delete model.value[key];
  emit('reset');
}

/** 加载 LOV 选项（本地字典优先，不重复请求） */
async function loadLovOptions() {
  for (const field of props.fields) {
    if (!field.lovCode || (field.dataSource && Object.keys(field.dataSource).length > 0)) continue;
    if (lovOptions.value[field.name]) continue;
    try {
      lovOptions.value[field.name] = await lovLoader.load(field);
    } catch {
      lovOptions.value[field.name] = [];
    }
  }
}

watch(() => props.fields, () => void loadLovOptions(), { deep: false });
onMounted(() => void loadLovOptions());
</script>

<style scoped>
.search-bar {
  margin-bottom: 16px;
}
.search-keyword {
  width: 220px;
}
.search-input {
  width: 180px;
}
.search-select {
  width: 180px;
}
.search-date {
  width: 260px;
}
.range-date {
  width: 124px;
}
.range-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.range-sep {
  color: var(--td-text-color-placeholder);
}
.range-number {
  width: 100px;
}
.range-text {
  width: 110px;
}
.search-actions {
  margin-left: auto;
}
</style>
