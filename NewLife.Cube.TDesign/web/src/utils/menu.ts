/**
 * 菜单工具：扁平化、关键字搜索（保留祖先）、路径面包屑。
 */
import type { MenuItem } from '@newlifex/cube';
import type { Component } from 'vue';
import { resolveIconComponent } from './icons';

/** 扁平化菜单树 */
export function flattenMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      result.push(item);
      if (item.children?.length) walk(item.children as MenuItem[]);
    }
  };
  walk(menus ?? []);
  return result;
}

/**
 * 是否为快捷入口过滤项。
 *
 * 魔方约定名称以 `~` 开头的根菜单只做分组占位，不进入菜单搜索与快捷入口。
 *
 * @param item 菜单项
 * @returns 是否应排除
 */
export function isQuickHiddenMenu(item: MenuItem): boolean {
  return (item.name ?? '').trim().startsWith('~');
}

/**
 * 过滤快捷入口（菜单搜索）：剔除 `~` 根菜单本身，但把其子节点提升到上一级。
 *
 * @param menus 菜单树
 * @returns 过滤后的菜单树
 */
export function filterQuickMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  for (const item of menus ?? []) {
    const children = filterQuickMenus((item.children ?? []) as MenuItem[]);
    if (isQuickHiddenMenu(item)) {
      result.push(...children);
      continue;
    }
    result.push({ ...item, children });
  }
  return result;
}

/**
 * 按关键字过滤菜单树，保留命中节点的祖先链。
 *
 * 关键字同时匹配名称、显示名与后端下发的拼音/首字母；`~` 根菜单不参与快捷搜索。
 *
 * @param menus 菜单树
 * @param keyword 关键字（空则原样返回）
 * @returns 过滤后的菜单树
 */
export function filterMenus(menus: MenuItem[], keyword: string): MenuItem[] {
  const text = (keyword ?? '').trim().toLowerCase();
  if (!text) return menus ?? [];
  const walk = (items: MenuItem[]): MenuItem[] => {
    const result: MenuItem[] = [];
    for (const item of items) {
      const children = item.children?.length ? walk(item.children as MenuItem[]) : [];
      if (isQuickHiddenMenu(item)) {
        // `~` 根菜单只做分组占位，命中时把子节点提升一级
        result.push(...children);
        continue;
      }
      const haystack = `${item.name ?? ''} ${item.displayName ?? ''} ${item.pinYin ?? ''} ${item.initials ?? ''}`.toLowerCase();
      const hit = haystack.includes(text);
      if (hit || children.length) {
        result.push({ ...item, children: (children.length ? children : hit ? item.children : []) as MenuItem[] });
      }
    }
    return result;
  };
  return walk(menus ?? []);
}

/** 归一化菜单/路由 URL：小写、去尾斜杠、补前导斜杠（后端菜单可能存 `Admin/User`） */
function normalizeUrl(value?: string | null): string {
  const text = (value ?? '').toLowerCase().replace(/\/+$/, '');
  if (!text) return '';
  return text.startsWith('/') ? text : `/${text}`;
}

/**
 * 查找路径对应的菜单节点链（根 → 当前）。
 *
 * @param menus 菜单树
 * @param path 当前路径，如 /School/Student
 * @returns 菜单链；未命中返回空数组
 */
export function findMenuChain(menus: MenuItem[], path: string): MenuItem[] {
  const target = normalizeUrl(path);
  const walk = (items: MenuItem[], chain: MenuItem[]): MenuItem[] | null => {
    for (const item of items) {
      const nextChain = [...chain, item];
      // 先找子节点，保证 /School/Student/Detail 命中更具体的「学生」而不是父级「教务系统」
      if (item.children?.length) {
        const found = walk(item.children as MenuItem[], nextChain);
        if (found) return found;
      }
      const url = normalizeUrl(item.url);
      if (url && (target === url || target.startsWith(`${url}/`))) return nextChain;
    }
    return null;
  };
  return walk(menus ?? [], []) ?? [];
}

/** 叶子菜单（有 URL 的可跳转项） */
export function leafMenus(menus: MenuItem[]): MenuItem[] {
  return flattenMenus(menus).filter((item) => !!item.url);
}

/**
 * 按 URL 查找菜单节点（大小写不敏感，允许目标 URL 是菜单 URL 的后缀）。
 *
 * @param menus 菜单树
 * @param url 当前路径
 * @returns 命中的菜单项
 */
export function findMenuByUrl(menus: MenuItem[], url: string): MenuItem | undefined {
  const target = normalizeUrl(url);
  if (!target) return undefined;
  const matches = flattenMenus(menus).filter((item) => {
    const menuUrl = normalizeUrl(item.url);
    return !!menuUrl && (target === menuUrl || target.startsWith(`${menuUrl}/`));
  });
  // 同一路径可能命中父子菜单，取最长（最具体）的一项
  return matches.sort((a, b) => (b.url?.length ?? 0) - (a.url?.length ?? 0))[0];
}

/** 顶栏（上下/混合布局）展示的根菜单：剔除 `~` 占位项 */
export function topMenus(menus: MenuItem[]): MenuItem[] {
  return (menus ?? []).filter((item) => !isQuickHiddenMenu(item));
}

/**
 * 混合布局侧栏菜单：返回选中根菜单的子节点；未选中时返回全部根菜单。
 *
 * @param menus 菜单树
 * @param rootId 当前根菜单编号
 * @returns 侧栏菜单树
 */
export function mixSideMenus(menus: MenuItem[], rootId?: number | null): MenuItem[] {
  const list = topMenus(menus);
  if (!rootId) return list;
  const root = list.find((item) => item.id === rootId);
  return root?.children?.length ? (root.children as MenuItem[]) : list;
}

/**
 * 将后端图标名解析为 TDesign 图标组件（侧栏菜单渲染入口）。
 *
 * @param icon 后端图标名（fa-* / Element Plus 名 / 语义名）
 * @returns TDesign 图标组件；未识别返回 undefined
 */
export function resolveMenuIcon(icon?: string): Component | undefined {
  return resolveIconComponent(icon);
}
