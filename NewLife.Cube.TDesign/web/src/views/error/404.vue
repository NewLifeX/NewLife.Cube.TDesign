<template>
  <div class="error-page">
    <t-result theme="404" title="404" description="抱歉，您访问的页面不存在">
      <template #extra>
        <t-space>
          <t-button theme="primary" @click="router.push('/home')">返回首页</t-button>
          <t-button variant="outline" @click="router.back()">返回上一页</t-button>
        </t-space>
      </template>
    </t-result>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
</script>

<style scoped>
.error-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
}
</style>
