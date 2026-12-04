<template>
  <t-dropdown v-if="!locked && options.length" :options="dropdownOptions" trigger="click" @click="onSelect">
    <t-button theme="default" variant="text" shape="square" :title="currentLabel">
      <template #icon><translate-icon /></template>
    </t-button>
  </t-dropdown>
</template>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { TranslateIcon } from 'tdesign-icons-vue-next';
import { useAppStore } from '@/stores/app';
import { applyHtmlLanguage, loadLanguage } from '@/utils/language';
import { setLocale } from '@/utils/i18n';

const appStore = useAppStore();

const language = computed(() => appStore.siteConfig?.language ?? null);
const locked = computed(() => !!language.value?.locked);
const options = computed(() => language.value?.options ?? []);

/** 当前语言：用户选择优先，其次服务端解析结果 */
const currentLanguage = computed(() => loadLanguage() || language.value?.current || language.value?.default || '');

watch(
  currentLanguage,
  (value) => applyHtmlLanguage(value),
  { immediate: true },
);

onMounted(() => applyHtmlLanguage(currentLanguage.value));

const currentLabel = computed(() => {
  const current = currentLanguage.value;
  const hit = options.value.find((item) => item.name === current);
  return hit?.nativeName || current || '语言';
});

const dropdownOptions = computed(() => [
  { content: '跟随系统', value: '__auto__' },
  ...options.value.map((item) => ({
    content: item.nativeName || item.englishName || item.name,
    value: item.name,
  })),
]);

function onSelect(data: { value?: string | number }) {
  const next = String(data.value ?? '');
  setLocale(next === '__auto__' ? '' : next);
  // 菜单、元数据与运行时消息均由服务端按请求语言返回，刷新以重新拉取
  window.location.reload();
}
</script>
