<!--
  状态页：403/404/429/500 与无元数据降级共用。
  TDesign 没有 Result 组件，这里用状态块（code/title/desc + 操作）复刻同等语义。
-->
<template>
  <div class="status-page">
    <div class="status-code">{{ code }}</div>
    <h2 class="status-title">{{ title }}</h2>
    <p class="status-desc">{{ description }}</p>
    <div class="status-actions">
      <slot>
        <t-button theme="primary" @click="goHome">{{ $t('返回首页') }}</t-button>
        <t-button variant="outline" @click="goBack">{{ $t('返回上一页') }}</t-button>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

withDefaults(
  defineProps<{
    code: string | number;
    title: string;
    description?: string;
  }>(),
  { description: '' },
);

const router = useRouter();

function goHome() {
  void router.push('/home');
}

function goBack() {
  if (window.history.length > 1) router.back();
  else void router.push('/home');
}
</script>
