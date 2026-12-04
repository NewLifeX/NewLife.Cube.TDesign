<template>
  <StatusPage code="403" :title="$t('没有访问权限')" :description="$t('当前账号没有访问该页面的权限。请联系管理员分配菜单或操作权限，或返回有权限的页面。')" />
</template>

<script setup lang="ts">
import StatusPage from '@/components/StatusPage.vue';
</script>
