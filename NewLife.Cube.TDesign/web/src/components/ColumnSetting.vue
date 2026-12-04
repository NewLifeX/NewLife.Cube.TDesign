<template>
  <t-popup trigger="click" placement="bottom-left" :show-arrow="false" @visible-change="onVisibleChange">
    <t-button variant="outline">
      <template #icon><setting-icon /></template>
      {{ $t('列设置') }}
    </t-button>
    <template #content>
      <div class="column-setting">
        <div class="column-header">
          <span>{{ $t('显示列与顺序') }}</span>
          <t-link theme="primary" @click="reset">{{ $t('恢复默认') }}</t-link>
        </div>
        <div class="column-list">
          <div v-for="(item, index) in orderedFields" :key="item.name" class="column-row">
            <t-checkbox :checked="!hidden.has(item.name.toLowerCase())" @change="(v: any) => toggle(item.name, !!v)">
              {{ item.header || item.displayName || item.name }}
            </t-checkbox>
            <t-space size="4px" class="column-tools">
              <t-select
                size="small"
                :value="fixedOf(item.name) || ''"
                class="fixed-select"
                @change="(v: any) => setFixed(item.name, v)"
              >
                <t-option value="" :label="$t('不固定')" />
                <t-option value="left" :label="$t('左固定')" />
                <t-option value="right" :label="$t('右固定')" />
              </t-select>
              <t-button size="small" variant="text" :disabled="index === 0" :aria-label="$t('上移')" @click="move(index, -1)">
                <template #icon><chevron-up-icon /></template>
              </t-button>
              <t-button size="small" variant="text" :disabled="index === orderedFields.length - 1" :aria-label="$t('下移')" @click="move(index, 1)">
                <template #icon><chevron-down-icon /></template>
              </t-button>
            </t-space>
          </div>
        </div>
      </div>
    </template>
  </t-popup>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { ChevronDownIcon, ChevronUpIcon, SettingIcon } from 'tdesign-icons-vue-next';
import type { DataField } from '@newlifex/cube';
import type { ColumnPrefs } from '@/utils/prefs';

const props = defineProps<{
  fields: DataField[];
}>();

const prefs = defineModel<ColumnPrefs>({ required: true });

const emit = defineEmits<{
  (e: 'change', prefs: ColumnPrefs): void;
}>();

const names = ref<string[]>([]);
const hidden = ref<Set<string>>(new Set());
const fixed = ref<Record<string, 'left' | 'right'>>({});

function syncFromPrefs() {
  const order = prefs.value.order?.length ? prefs.value.order : props.fields.map((field) => field.name);
  const byName = new Map(props.fields.map((field) => [field.name.toLowerCase(), field]));
  const ordered: string[] = [];
  for (const name of order) {
    const field = byName.get(name.toLowerCase());
    if (field && !ordered.includes(field.name)) ordered.push(field.name);
  }
  for (const field of props.fields) {
    if (!ordered.includes(field.name)) ordered.push(field.name);
  }
  names.value = ordered;

  const nextHidden = new Set((prefs.value.hidden ?? []).map((name) => name.toLowerCase()));
  for (const field of props.fields) {
    // 元数据默认不可见的列保持隐藏，除非用户显式打开
    if (field.visible === false && !(prefs.value.order ?? []).length) nextHidden.add(field.name.toLowerCase());
  }
  hidden.value = nextHidden;
  const nextFixed: Record<string, 'left' | 'right'> = {};
  for (const [key, value] of Object.entries(prefs.value.fixed ?? {})) {
    if (value === 'left' || value === 'right') nextFixed[key] = value;
  }
  for (const field of props.fields) {
    if (field.fixed === 'left' || field.fixed === 'right') nextFixed[field.name] = field.fixed;
  }
  fixed.value = nextFixed;
}

watch(() => props.fields, syncFromPrefs, { immediate: true, deep: false });
watch(prefs, syncFromPrefs, { deep: true });

const orderedFields = computed(() => {
  const byName = new Map(props.fields.map((field) => [field.name, field]));
  return names.value.map((name) => byName.get(name)).filter((field): field is DataField => !!field);
});

function publish() {
  const orders = orderedFields.value.map((field) => field.name);
  const hiddenNames = orderedFields.value.filter((field) => hidden.value.has(field.name.toLowerCase())).map((field) => field.name);
  const fixedMap: Record<string, 'left' | 'right'> = {};
  for (const field of orderedFields.value) {
    const value = fixed.value[field.name];
    if (value === 'left' || value === 'right') fixedMap[field.name] = value;
  }
  const next: ColumnPrefs = { order: orders, hidden: hiddenNames, fixed: fixedMap };
  emit('change', next);
}

function fixedOf(name: string): 'left' | 'right' | '' {
  return fixed.value[name] ?? '';
}

function setFixed(name: string, value: unknown) {
  const next = { ...fixed.value };
  if (value === 'left' || value === 'right') next[name] = value;
  else delete next[name];
  fixed.value = next;
  publish();
}

function toggle(name: string, checked: boolean) {
  const key = name.toLowerCase();
  if (checked) hidden.value.delete(key);
  else hidden.value.add(key);
  hidden.value = new Set(hidden.value);
  publish();
}

function move(index: number, delta: number) {
  const target = index + delta;
  if (target < 0 || target >= names.value.length) return;
  const next = [...names.value];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  names.value = next;
  publish();
}

function reset() {
  const order = props.fields.map((field) => field.name);
  const defaultHidden = props.fields.filter((field) => field.visible === false).map((field) => field.name);
  const defaultFixed: Record<string, 'left' | 'right'> = {};
  for (const field of props.fields) {
    if (field.fixed === 'left' || field.fixed === 'right') defaultFixed[field.name] = field.fixed;
  }
  emit('change', { order, hidden: defaultHidden, fixed: defaultFixed });
  names.value = order;
  hidden.value = new Set(defaultHidden.map((name) => name.toLowerCase()));
  fixed.value = defaultFixed;
}

function onVisibleChange() {
  syncFromPrefs();
}
</script>

<style scoped>
.column-setting {
  width: 320px;
}
.column-tools {
  flex-shrink: 0;
}
.fixed-select {
  width: 86px;
}
.column-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}
.column-list {
  max-height: 320px;
  overflow-y: auto;
}
.column-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 0;
}
</style>
