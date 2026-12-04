<template>
  <StatusPage code="404" :title="$t('页面不存在')" :description="$t('访问的地址不存在或已被移除。请检查链接是否正确，或返回工作台继续操作。')" />
</template>

<script setup lang="ts">
import StatusPage from '@/components/StatusPage.vue';
</script>
