<!--
  递归菜单渲染。
  - visible=false 的节点不渲染为可点击项：有子节点时只作为分组标题（顶栏模式下直接内联子节点）。
  - 新窗口打开由布局层按菜单的 newWindow 决定，这里只负责结构与图标。
-->
<template>
  <template v-for="item in menus" :key="itemKey(item)">
    <!-- 隐藏节点：仅作为分组标题 -->
    <t-menu-group v-if="item.visible === false && hasChildren(item) && groupMode === 'group'" :title="labelOf(item)">
      <MenuTree :menus="item.children as MenuItem[]" :group-mode="groupMode" />
    </t-menu-group>
    <MenuTree v-else-if="item.visible === false && hasChildren(item)" :menus="item.children as MenuItem[]" :group-mode="groupMode" />

    <t-submenu v-else-if="hasChildren(item)" :value="'sub-' + item.id" :title="labelOf(item)">
      <template #icon>
        <component :is="iconOf(item)" v-if="iconOf(item)" />
        <ellipsis-icon v-else />
      </template>
      <MenuTree :menus="item.children as MenuItem[]" :group-mode="groupMode" />
    </t-submenu>

    <t-menu-item v-else-if="item.visible !== false" :value="itemKey(item)" :title="labelOf(item)">
      <template #icon>
        <component :is="iconOf(item)" v-if="iconOf(item)" />
        <ellipsis-icon v-else />
      </template>
      {{ labelOf(item) }}
    </t-menu-item>
  </template>
</template>

<script setup lang="ts">
import type { MenuItem } from '@newlifex/cube';
import { EllipsisIcon } from 'tdesign-icons-vue-next';
import { resolveMenuIcon } from '@/utils/menu';
import { translate } from '@/utils/i18n';

defineOptions({ name: 'MenuTree' });

withDefaults(
  defineProps<{
    menus: MenuItem[];
    /** group：隐藏节点用分组标题；inline：隐藏节点直接展开子节点（顶栏/混合布局） */
    groupMode?: 'group' | 'inline';
  }>(),
  { groupMode: 'group' },
);

function hasChildren(item: MenuItem): boolean {
  return !!item.children?.length;
}

function labelOf(item: MenuItem): string {
  return translate(item.displayName || item.name);
}

function itemKey(item: MenuItem): string {
  const url = item.url || '';
  return url.startsWith('/') ? url : url ? `/${url}` : `menu-${item.id}`;
}

function iconOf(item: MenuItem): unknown {
  const data = item as { icon?: string };
  // 菜单未配置 icon 时用实体名兜底（Widget / CronJob / Attachment…），避免整列落到同一个兜底图标
  return resolveMenuIcon(data.icon) ?? resolveMenuIcon(item.name);
}
</script>
