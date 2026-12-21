<!--
  页签右键菜单：在任意页签上右键（或按 Shift+F10 / 菜单键）打开，动作始终作用于目标页签。
  菜单挂在 body 上并收拢在视口内；点击外部、Esc、滚动或窗口缩放时关闭。
  本组件只负责菜单与可用状态，关闭/刷新/跳转由布局执行。
-->
<template>
  <Teleport to="body">
    <div
      v-if="visible && target"
      ref="menuEl"
      class="tab-context-menu"
      role="menu"
      :style="menuStyle"
      @contextmenu.prevent
    >
      <button
        type="button"
        class="tab-context-item"
        role="menuitem"
        data-action="refresh"
        @click="select('refresh')"
      >
        <RefreshIcon class="tab-context-icon" aria-hidden="true" />
        {{ $t('刷新当前页') }}
      </button>
      <div class="tab-context-separator" role="separator" />
      <button
        type="button"
        class="tab-context-item"
        role="menuitem"
        data-action="close"
        :disabled="!state.close"
        @click="select('close')"
      >
        <CloseIcon class="tab-context-icon" aria-hidden="true" />
        {{ $t('关闭当前') }}
      </button>
      <button
        type="button"
        class="tab-context-item"
        role="menuitem"
        data-action="close-others"
        :disabled="!state.closeOthers"
        @click="select('closeOthers')"
      >
        <MinusCircleIcon class="tab-context-icon" aria-hidden="true" />
        {{ $t('关闭其他') }}
      </button>
      <button
        type="button"
        class="tab-context-item"
        role="menuitem"
        data-action="close-all"
        :disabled="!state.closeAll"
        @click="select('closeAll')"
      >
        <CloseCircleIcon class="tab-context-icon" aria-hidden="true" />
        {{ $t('关闭全部') }}
      </button>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
import { CloseCircleIcon, CloseIcon, MinusCircleIcon, RefreshIcon } from 'tdesign-icons-vue-next';
import type { TabItem } from '@newlifex/cube';
import {
  clampTabMenuPosition,
  getTabMenuState,
  type TabMenuAction,
  type TabMenuPoint,
} from '@/utils/tabMenu';

type MenuEvent = MouseEvent | KeyboardEvent;

const props = defineProps<{
  /** 当前所有页签，用于计算菜单各项可用状态 */
  tabs: TabItem[];
}>();

const emit = defineEmits<{
  /** 用户选择菜单动作，目标为右键时的页签 */
  (e: 'select', action: TabMenuAction, tab: TabItem): void;
}>();

const visible = ref(false);
const targetId = ref('');
const menuEl = ref<HTMLElement | null>(null);
const position = ref<TabMenuPoint>({ left: 0, top: 0 });
let pointer = { x: 0, y: 0 };
let listening = false;

const target = computed(() => props.tabs.find((tab) => tab.id === targetId.value) ?? null);
const state = computed(() => getTabMenuState(props.tabs, targetId.value));
const menuStyle = computed(() => ({
  left: `${position.value.left}px`,
  top: `${position.value.top}px`,
}));

/** 按菜单实际尺寸重新收拢位置（打开后首帧菜单尺寸可能还未测量） */
function placeMenu() {
  const el = menuEl.value;
  const width = el?.offsetWidth || 160;
  const height = el?.offsetHeight || 168;
  position.value = clampTabMenuPosition(
    pointer.x,
    pointer.y,
    width,
    height,
    window.innerWidth,
    window.innerHeight,
  );
}

/**
 * 打开菜单。
 *
 * @param event 触发事件；右键用鼠标坐标，键盘操作则以当前目标元素底边定位
 * @param tab 右键目标页签
 */
async function open(event: MenuEvent, tab: TabItem) {
  event.preventDefault();
  event.stopPropagation();

  if ('clientX' in event && event.type === 'contextmenu') {
    pointer = { x: event.clientX, y: event.clientY };
  } else {
    const anchor = event.currentTarget as HTMLElement | null;
    const rect = anchor?.getBoundingClientRect();
    pointer = rect ? { x: rect.left + 4, y: rect.bottom } : { x: 0, y: 0 };
  }

  targetId.value = tab.id;
  visible.value = true;
  position.value = clampTabMenuPosition(pointer.x, pointer.y, 160, 168, window.innerWidth, window.innerHeight);
  addListeners();
  await nextTick();
  placeMenu();
}

/** 关闭菜单并移除全局监听 */
function close() {
  if (!visible.value) return;
  visible.value = false;
  targetId.value = '';
  removeListeners();
}

/**
 * 选择菜单动作：不可用项不触发，触发后立即收起菜单。
 *
 * @param action 菜单动作
 */
function select(action: TabMenuAction) {
  if (!target.value || !state.value) {
    close();
    return;
  }
  const available = state.value;
  const enabled =
    action === 'refresh'
      ? available.refresh
      : action === 'close'
        ? available.close
        : action === 'closeOthers'
          ? available.closeOthers
          : available.closeAll;
  if (!enabled) return;

  const tab = target.value;
  close();
  emit('select', action, tab);
}

function onOutsidePointer(event: Event) {
  const node = event.target as Node | null;
  if (node && menuEl.value?.contains(node)) return;
  close();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close();
}

function onDismiss() {
  close();
}

function addListeners() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener('mousedown', onOutsidePointer, true);
  document.addEventListener('touchstart', onOutsidePointer, true);
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('scroll', onDismiss, true);
  window.addEventListener('resize', onDismiss);
  window.addEventListener('blur', onDismiss);
}

function removeListeners() {
  if (!listening || typeof document === 'undefined') return;
  listening = false;
  document.removeEventListener('mousedown', onOutsidePointer, true);
  document.removeEventListener('touchstart', onOutsidePointer, true);
  document.removeEventListener('keydown', onKeydown, true);
  window.removeEventListener('scroll', onDismiss, true);
  window.removeEventListener('resize', onDismiss);
  window.removeEventListener('blur', onDismiss);
}

onBeforeUnmount(removeListeners);

defineExpose({ open, close });
</script>

<style scoped>
.tab-context-menu {
  position: fixed;
  z-index: 9999;
  min-width: 152px;
  padding: 4px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--cube-radius, 6px);
  background: var(--td-bg-color-container);
  box-shadow: var(--cube-shadow-pop);
}
.tab-context-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 12px;
  border: 0;
  border-radius: var(--cube-radius-sm, 3px);
  background: transparent;
  color: var(--td-text-color-primary);
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.tab-context-icon {
  flex: none;
  width: 16px;
  height: 16px;
  color: currentColor;
}
.tab-context-item:hover:not(:disabled) {
  background: var(--td-bg-color-container-hover);
}
.tab-context-item:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: -2px;
}
.tab-context-item:disabled {
  color: var(--td-text-color-disabled, #bbb);
  cursor: not-allowed;
}
.tab-context-separator {
  height: 1px;
  margin: 4px 0;
  background: var(--td-component-border);
}
</style>
