/**
 * 页签右键菜单的可用状态与视口定位（纯逻辑）。
 *
 * 动作语义与最新 Vue 皮肤及共享包 `getTabMenuState` 一致：
 * 菜单动作始终作用于右键的目标标签；固定标签不可单独关闭，但仍可对其执行「关闭其他 / 关闭全部」。
 * 共享包当前测试版尚未导出 getTabMenuState，皮肤先保留同口径的本地实现，待共享包发布后可切回。
 */
import type { TabItem } from '@newlifex/cube';

/** 页签右键菜单动作 */
export type TabMenuAction = 'refresh' | 'close' | 'closeOthers' | 'closeAll';

/** 页签右键菜单各项是否可用 */
export interface TabMenuState {
  /** 刷新始终可用 */
  refresh: boolean;
  /** 当前标签是否可关闭 */
  close: boolean;
  /** 是否存在其他可关闭的标签 */
  closeOthers: boolean;
  /** 是否存在可关闭的标签 */
  closeAll: boolean;
}

/**
 * 计算页签右键菜单各项是否可用。
 *
 * @param tabs 当前标签列表
 * @param id 右键目标标签 id
 * @returns 菜单各项可用状态；目标标签不存在时全部不可用
 */
export function getTabMenuState(tabs: TabItem[], id: string): TabMenuState {
  const list = tabs ?? [];
  const target = list.find((item) => item.id === id);
  if (!target) return { refresh: false, close: false, closeOthers: false, closeAll: false };

  return {
    refresh: true,
    close: target.closable,
    closeOthers: list.some((item) => item.closable && item.id !== id),
    closeAll: list.some((item) => item.closable),
  };
}

/** 菜单在视口内的安全边距 */
export const TAB_MENU_GAP = 8;

/** 视口内的菜单位置 */
export interface TabMenuPoint {
  left: number;
  top: number;
}

/**
 * 将菜单位置收拢到视口内，优先保留鼠标所在的位置。
 *
 * @param x 鼠标横坐标
 * @param y 鼠标纵坐标
 * @param menuWidth 菜单实际宽度
 * @param menuHeight 菜单实际高度
 * @param viewportWidth 视口宽度
 * @param viewportHeight 视口高度
 * @param gap 视口安全边距
 * @returns 不超出视口的菜单位置
 */
export function clampTabMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  gap = TAB_MENU_GAP,
): TabMenuPoint {
  const maxLeft = Math.max(gap, viewportWidth - menuWidth - gap);
  const maxTop = Math.max(gap, viewportHeight - menuHeight - gap);

  return {
    left: Math.min(Math.max(x, gap), maxLeft),
    top: Math.min(Math.max(y, gap), maxTop),
  };
}
