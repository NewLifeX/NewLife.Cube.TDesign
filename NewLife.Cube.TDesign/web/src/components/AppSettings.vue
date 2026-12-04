<!--
  外观设置抽屉：主题三态、布局三态、密度两态与界面语言。
  主题/布局/密度立即生效并持久化；语言交由服务端按 Accept-Language 本地化后刷新。
-->
<template>
  <t-drawer v-model:visible="visible" header="外观与语言" size="320px" :footer="false">
    <div class="setting-block">
      <div class="setting-title">主题</div>
      <t-radio-group :value="appStore.themeMode" variant="default-filled" @change="(v: any) => appStore.setThemeMode(v)">
        <t-radio-button value="light">浅色</t-radio-button>
        <t-radio-button value="dark">深色</t-radio-button>
        <t-radio-button value="auto">跟随系统</t-radio-button>
      </t-radio-group>
    </div>

    <div class="setting-block">
      <div class="setting-title">布局</div>
      <t-radio-group :value="appStore.layout" variant="default-filled" @change="(v: any) => appStore.setLayout(v)">
        <t-radio-button value="side">左右</t-radio-button>
        <t-radio-button value="top">上下</t-radio-button>
        <t-radio-button value="mix">混合</t-radio-button>
      </t-radio-group>
    </div>

    <div class="setting-block">
      <div class="setting-title">密度</div>
      <t-radio-group :value="appStore.density" variant="default-filled" @change="(v: any) => appStore.setDensity(v)">
        <t-radio-button value="default">标准</t-radio-button>
        <t-radio-button value="compact">紧凑</t-radio-button>
      </t-radio-group>
    </div>

    <div v-if="languageOptions.length && !languageLocked" class="setting-block">
      <div class="setting-title">语言</div>
      <t-select :value="currentLanguage || '__auto__'" style="width: 100%" @change="onLanguageChange">
        <t-option value="__auto__" label="跟随浏览器" />
        <t-option v-for="item in languageOptions" :key="item.name" :value="item.name" :label="item.nativeName || item.englishName || item.name" />
      </t-select>
    </div>

    <t-alert theme="info" message="设置保存在当前浏览器；登录后菜单、字段与提示文案随语言由服务端下发。" />
  </t-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useAppStore } from '@/stores/app';
import { applyHtmlLanguage, loadLanguage, saveLanguage } from '@/utils/language';

const visible = defineModel<boolean>({ default: false });

const appStore = useAppStore();
const languageOptions = computed(() => appStore.siteConfig?.language?.options ?? []);
const languageLocked = computed(() => !!appStore.siteConfig?.language?.locked);
const currentLanguage = computed(() => loadLanguage() || appStore.siteConfig?.language?.current || '');

function onLanguageChange(value: string | number) {
  const next = String(value ?? '');
  saveLanguage(next === '__auto__' ? '' : next);
  applyHtmlLanguage(next === '__auto__' ? appStore.siteConfig?.language?.default : next);
  // 菜单、元数据与运行时消息均由服务端按请求语言返回，刷新以重新拉取
  window.location.reload();
}
</script>

<style scoped>
.setting-block {
  margin-bottom: 24px;
}
.setting-title {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}
</style>
