<!--
  Cron 表达式编辑器（SPA-34r）：六段输入 + 常用模板一键套用 + 人话预览。
  星期允许 MON 等英文缩写，提交前统一归一为数字；段数不足给出提示。
  渲染交给 TDesign；表达式运算集中在 utils/cron.ts，便于单测。
-->
<template>
  <div class="cron-editor" :class="{ 'is-disabled': disabled }" data-testid="cron-editor">
    <div class="cron-presets">
      <t-tag
        v-for="preset in presets"
        :key="preset.value"
        :theme="normalized === preset.value ? 'primary' : 'default'"
        :variant="normalized === preset.value ? 'dark' : 'light'"
        class="cron-preset"
        :class="{ 'is-clickable': !disabled }"
        :data-testid="`cron-preset-${preset.value.replace(/\s+/g, '_')}`"
        @click="applyPreset(preset.value)"
      >
        {{ $t(preset.key) }}
      </t-tag>
    </div>

    <div class="cron-segments">
      <div v-for="(segment, index) in segments" :key="segment" class="cron-segment">
        <label class="cron-label">{{ $t(segmentLabels[index]) }}</label>
        <t-input
          :value="values[index]"
          :disabled="disabled"
          :placeholder="placeholders[index]"
          size="small"
          :data-testid="`cron-segment-${segment}`"
          @change="(value: any) => onSegmentInput(index, String(value ?? ''))"
        />
      </div>
    </div>

    <div class="cron-raw">
      <span class="cron-raw__label">{{ $t('当前表达式') }}</span>
      <t-input
        :value="text"
        :disabled="disabled"
        :placeholder="$t('请输入六段表达式，如 0 */5 * * * *')"
        data-testid="cron-raw"
        @change="(value: any) => commit(String(value ?? ''))"
      />
    </div>

    <p v-if="summary" class="cron-summary" data-testid="cron-summary">{{ summary }}</p>
    <p v-else-if="hint" class="cron-warning" data-testid="cron-hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  normalizeCronWeekdays,
  describeCron,
  cronSegments,
  isCompleteCron,
  validateCron,
  CRON_PRESETS,
  CRON_RANGES,
  CRON_SEGMENTS,
} from '@/utils/cron';
import { translate } from '@/utils/i18n';

const props = withDefaults(
  defineProps<{
    modelValue?: string | null;
    disabled?: boolean;
    placeholder?: string;
  }>(),
  { modelValue: '', disabled: false, placeholder: '' },
);

const emit = defineEmits<{
  'update:modelValue': [value: string];
  invalid: [value: boolean];
}>();

/** 常用模板（组件内引用词条，便于一键套用） */
const presets = CRON_PRESETS;

/** 段名集合与中文标签 */
const segments = CRON_SEGMENTS;
const segmentLabels = ['秒', '分', '时', '日', '月', '周'];

/** 每段占位提示（取值范围） */
const placeholders = CRON_SEGMENTS.map((segment) => {
  const { min, max } = CRON_RANGES[segment];
  return `${min}-${max}`;
});

/** 本地文本：提交前已归一（星期缩写 → 数字） */
const text = ref('');

watch(
  () => props.modelValue,
  (value) => {
    const next = String(value ?? '');
    if (next !== text.value) text.value = next;
  },
  { immediate: true },
);

/** 六段拆分；缺失段补 `*`，仅用于展示 */
const values = computed(() => cronSegments(normalized.value));

/** 归一后的表达式：外部值可能仍带 MON 等缩写，回显时也归一 */
const normalized = computed(() => normalizeCronWeekdays(text.value));

/** 段数或取值不合法时给出提示（文案走词表） */
const hint = computed(() => {
  if (!text.value.trim()) return '';
  const result = validateCron(normalized.value);
  if (result === 'incomplete') return translate('表达式需要 6 段：秒 分 时 日 月 周');
  if (result === 'invalid') return translate('存在超出取值范围的段，请检查后重试');
  return '';
});

/** 人话预览：仅完整表达式才生成 */
const summary = computed(() => (isCompleteCron(normalized.value) && !hint.value ? describeCron(normalized.value) : ''));

/**
 * 提交表达式：星期缩写归一为数字后向外抛出；校验不通过时不抛出并给出提示。
 *
 * @param value 新表达式
 */
function commit(value: string) {
  if (props.disabled) return;
  const next = normalizeCronWeekdays(value.trim());
  text.value = next;
  // 非法表达式不向上提交，避免脏值落库；界面保留输入与提示供修正
  if (next && validateCron(next) !== null) {
    emit('invalid', true);
    return;
  }
  emit('invalid', false);
  emit('update:modelValue', next);
}

/**
 * 单段修改：拼回六段后提交。
 *
 * @param index 段序号（0-5）
 * @param value 新值
 */
function onSegmentInput(index: number, value: string) {
  const parts = [...values.value];
  parts[index] = value.trim() || '*';
  commit(parts.join(' '));
}

/**
 * 套用常用模板。
 *
 * @param value 模板表达式
 */
function applyPreset(value: string) {
  if (!props.disabled) commit(value);
}
</script>

<style scoped>
.cron-editor {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
}
.cron-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cron-preset.is-clickable {
  cursor: pointer;
}
.cron-segments {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 6px;
}
.cron-segment {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cron-label {
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
.cron-raw {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cron-raw__label {
  color: var(--td-text-color-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.cron-summary {
  margin: 0;
  color: var(--td-text-color-secondary);
  font-size: 12px;
}
.cron-warning {
  margin: 0;
  color: var(--td-warning-color);
  font-size: 12px;
}
.is-disabled .cron-preset {
  cursor: not-allowed;
  opacity: 0.6;
}
@media (max-width: 720px) {
  .cron-segments {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
