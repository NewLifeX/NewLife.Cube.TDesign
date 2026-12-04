<template>
  <div class="status-wrap">
    <StatusPage code="429" :title="$t('操作过于频繁')" :description="`请求被限流${retry > 0 ? `，请在 ${retry} 秒后重试` : '，请稍后重试'}。`">
      <t-button theme="primary" :disabled="retry > 0" @click="retryNow">
        {{ retry > 0 ? `${retry} 秒后可重试` : '重新加载' }}
      </t-button>
      <t-button variant="outline" @click="router.push('/home')">{{ $t('返回首页') }}</t-button>
    </StatusPage>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import StatusPage from '@/components/StatusPage.vue';

const router = useRouter();
const route = useRoute();
const retry = ref(Number(route.query.retry ?? 0) || 0);
let timer: ReturnType<typeof setInterval> | null = null;

function retryNow() {
  const redirect = String(route.query.redirect ?? '/home');
  window.location.assign(redirect.startsWith('/') ? redirect : '/home');
}

onMounted(() => {
  if (retry.value <= 0) return;
  timer = setInterval(() => {
    retry.value -= 1;
    if (retry.value <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 1000);
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>
