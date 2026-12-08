<!--
  菜单搜索（Ctrl+K）：按名称/拼音/首字母模糊匹配，回车跳转首个结果。
-->
<template>
  <t-dialog
    v-model:visible="visible"
    :header="$t('搜索菜单')"
    :footer="false"
    width="520px"
    placement="top"
    @opened="focusInput"
  >
    <t-input
      ref="inputRef"
      v-model="keyword"
      :placeholder="$t('输入菜单名称、拼音或首字母')"
      clearable
      @enter="activateFirst"
    >
      <template #prefix-icon><search-icon /></template>
    </t-input>

    <div class="menu-search-list">
      <div
        v-for="item in results"
        :key="item.url"
        class="menu-search-item"
        :class="{ active: item.url === activeUrl }"
        @click="go(item.url)"
      >
        <component :is="iconOf(item)" v-if="iconOf(item)" class="menu-search-icon" />
        <div class="menu-search-text">
          <span class="menu-search-path">{{ item.path }}</span>
          <span v-if="item.pinYin" class="menu-search-pinyin">{{ item.pinYin }}</span>
        </div>
      </div>
      <t-empty v-if="!results.length" size="small" :description="$t('没有匹配的菜单')" />
    </div>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useRouter } from 'vue-router';
import { SearchIcon } from 'tdesign-icons-vue-next';
import type { MenuItem } from '@newlifex/cube';
import { useUserStore } from '@/stores/user';
import { buildMenuSearchEntries, searchMenuEntries, type MenuSearchEntry } from '@/utils/menu';
import { resolveIconComponent } from '@/utils/icons';

const visible = defineModel<boolean>({ default: false });

const router = useRouter();
const userStore = useUserStore();
const keyword = ref('');
const inputRef = ref<{ focus?: () => void } | null>(null);

// searchable=false 的菜单不进入候选，但仍保留在菜单树里供页头匹配与路由使用
const entries = computed(() => buildMenuSearchEntries(userStore.menus as MenuItem[]));

const results = computed(() => searchMenuEntries(entries.value, keyword.value));

const activeUrl = computed(() => results.value[0]?.url ?? '');

function focusInput() {
  void nextTick(() => inputRef.value?.focus?.());
}

function go(url: string) {
  if (!url) return;
  visible.value = false;
  keyword.value = '';
  void router.push(url);
}

function activateFirst() {
  go(activeUrl.value);
}

function iconOf(item: MenuSearchEntry) {
  return resolveIconComponent(item.icon) ?? resolveIconComponent(item.name);
}
</script>

<style scoped>
.menu-search-list {
  margin-top: 12px;
  max-height: 360px;
  overflow-y: auto;
}
.menu-search-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 4px;
  cursor: pointer;
}
.menu-search-item:hover,
.menu-search-item.active {
  background: var(--td-bg-color-container-hover);
}
.menu-search-icon {
  color: var(--td-text-color-secondary);
}
.menu-search-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.menu-search-path {
  font-size: 13px;
  color: var(--td-text-color-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.menu-search-pinyin {
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
</style>
