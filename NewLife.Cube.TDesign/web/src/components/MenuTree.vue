<template>
  <template v-for="item in menus" :key="itemKey(item)">
    <t-submenu v-if="item.children?.length" :value="'sub-' + item.id" :title="item.displayName || item.name">
      <template #icon>
        <component :is="iconOf(item)" v-if="iconOf(item)" />
        <app-icon v-else />
      </template>
      <MenuTree :menus="item.children as MenuItem[]" />
    </t-submenu>
    <t-menu-item v-else :value="itemKey(item)">
      <template #icon>
        <component :is="iconOf(item)" v-if="iconOf(item)" />
        <app-icon v-else />
      </template>
      {{ item.displayName || item.name }}
    </t-menu-item>
  </template>
</template>

<script setup lang="ts">
import type { MenuItem } from '@newlifex/cube';
import { AppIcon } from 'tdesign-icons-vue-next';
import { resolveIconComponent } from '@/utils/icons';

defineOptions({ name: 'MenuTree' });

defineProps<{
  menus: MenuItem[];
}>();

function itemKey(item: MenuItem): string {
  const url = item.url || '';
  return url.startsWith('/') ? url : url ? `/${url}` : `menu-${item.id}`;
}

function iconOf(item: MenuItem): unknown {
  return resolveIconComponent((item as { icon?: string }).icon);
}
</script>
