<template>
  <router-view />
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { useAppStore } from '@/stores/app';

const appStore = useAppStore();

onMounted(() => appStore.initChrome());
</script>

<style>
/*
 * 全局设计令牌与骨架样式。
 * 只补充 TDesign 语义变量未覆盖的部分：布局宽度、密度、焦点环、状态页与 2K 内容上限。
 * 圆角只用 3px（控件）/ 6px（卡片弹层）两档，卡片靠 1px 边框分层，不用阴影。
 */
:root {
  --cube-aside-width: 232px;
  --cube-aside-collapsed-width: 64px;
  --cube-header-height: 56px;
  --cube-radius-sm: 3px;
  --cube-radius: 6px;
  --cube-shadow-pop: 0 6px 24px rgba(0, 0, 0, 0.12);
  --cube-content-max: 1440px;
}

html[data-density='compact'] {
  --td-comp-paddingTB-m: 8px;
  --td-comp-paddingLR-m: 12px;
  --td-font-size-body-medium: 13px;
}

html[data-density='compact'] .t-card__body,
html[data-density='compact'] .t-card__header {
  padding: 12px;
}

html[data-density='compact'] .t-table td,
html[data-density='compact'] .t-table th {
  padding: 6px 12px;
}

html[data-density='compact'] .t-form__item {
  margin-bottom: 12px;
}

html[data-layout='top'] .cube-aside,
html[data-layout='top'] .cube-mobile-menu {
  display: none !important;
}

/* 2K/4K 内容上限，避免宽屏只占中间一条 */
@media (min-width: 1920px) {
  :root {
    --cube-content-max: 1840px;
  }
}

@media (min-width: 2400px) {
  :root {
    --cube-content-max: 2080px;
  }
}

.t-layout,
.t-layout__content {
  min-width: 0;
}

*:focus-visible {
  outline: 2px solid var(--td-brand-color-focus, #d9e1ff);
  outline-offset: 2px;
}

/* 状态页（403/404/429/500） */
.status-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  padding: 32px 16px;
  text-align: center;
}

.status-code {
  font-size: 56px;
  font-weight: 700;
  line-height: 1;
  color: var(--td-brand-color, #0052d9);
}

.status-title {
  margin: 16px 0 8px;
  font-size: 20px;
  font-weight: 600;
}

.status-desc {
  max-width: 520px;
  margin: 0 0 20px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.status-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

/* 表格横向滚动：窄屏不挤压列 */
.cube-table-scroll {
  width: 100%;
  overflow-x: auto;
}

html[dir='rtl'] .cube-table-scroll {
  direction: rtl;
}

/* 表格行底色（由字段 class 约定 row-* 触发） */
.cube-row-danger > td {
  background: var(--td-error-color-1, #fff0ed) !important;
}

.cube-row-warning > td {
  background: var(--td-warning-color-1, #fff1e9) !important;
}

.cube-row-success > td {
  background: var(--td-success-color-1, #e3f9e9) !important;
}

.cube-row-muted > td {
  color: var(--td-text-color-placeholder);
  background: var(--td-bg-color-container-hover, #f5f5f5) !important;
}

/* 表单较长时弹窗内部滚动，保证底部操作按钮可达 */
.t-dialog__body {
  max-height: calc(100vh - 240px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
</style>
