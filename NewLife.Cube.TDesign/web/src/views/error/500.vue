<template>
  <StatusPage code="500" :title="$t('服务暂时不可用')" :description="message">
    <t-button theme="primary" @click="reload">{{ $t('重新加载') }}</t-button>
    <t-button variant="outline" @click="router.push('/home')">{{ $t('返回首页') }}</t-button>
  </StatusPage>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import StatusPage from '@/components/StatusPage.vue';

const route = useRoute();
const router = useRouter();
const message = computed(() => String(route.query.message || '服务器处理请求时发生错误。请稍后重试，若持续失败请联系管理员。'));

function reload() {
  window.location.reload();
}
</script>
