/**
 * 菜单工具：扁平化、关键字搜索（保留祖先）、路径面包屑。
 */
import type { MenuItem } from '@newlifex/cube';
import type { Component } from 'vue';
import { resolveIconComponent } from './icons';
import { translate } from './i18n';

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
 * 关键字同时匹配名称、显示名与后端下发的拼音/首字母；`~` 根菜单不参与快捷搜索；
 * 显式 `searchable=false` 的节点自身不参与命中（有可命中的子节点时仍作为祖先保留）。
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
    const haystack = `${item.name ?? ''} ${item.displayName ?? ''} ${translate(item.displayName ?? '')} ${item.pinYin ?? ''} ${item.initials ?? ''}`.toLowerCase();
      const hit = isMenuSearchable(item) && haystack.includes(text);
      if (hit || children.length) {
        const kept = children.length ? children : hit ? (item.children ? omitUnsearchable(item.children as MenuItem[]) : item.children) : [];
        result.push({ ...item, children: kept as MenuItem[] });
      }
    }
    return result;
  };
  return walk(menus ?? []);
}

/**
 * 菜单项是否参与菜单搜索。
 *
 * 后端 `/Cube/MenuTree` 下发 `searchable`，共享包 0.2.0 的 MenuItem 尚未声明该字段。
 * 只有显式 `searchable=false` 才排除；未标记（含隐藏菜单）保持既有行为。
 * 该标记只影响搜索，不影响页头菜单匹配、路由、面包屑与菜单权限。
 *
 * @param item 菜单项
 * @returns 是否参与搜索
 */
export function isMenuSearchable(item: MenuItem | null | undefined): boolean {
  return !!item && (item as { searchable?: boolean }).searchable !== false;
}

/** 递归剔除显式 searchable=false 的节点（连同其子树）。用于命中上级目录后带出整棵子树的场景：禁搜目录不能被带回 */
function omitUnsearchable(items: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  for (const item of items) {
    if (!isMenuSearchable(item)) continue;
    const children = item.children?.length ? omitUnsearchable(item.children as MenuItem[]) : [];
    result.push(children.length === (item.children?.length ?? 0) ? item : { ...item, children });
  }
  return result;
}

/** 菜单搜索对话框的候选项 */
export interface MenuSearchEntry {
  url: string;
  /** 展示用完整路径（含全部祖先） */
  path: string;
  /** 参与匹配的路径：只含可搜节点（不拼入 searchable=false 的祖先名），避免输入禁搜目录名命中其子项 */
  searchPath: string;
  pinYin: string;
  initials: string;
  icon?: string;
  name?: string;
}

/**
 * 构建菜单搜索候选：带地址的可见菜单，剔除 `~` 占位根与显式 searchable=false 的菜单。
 *
 * 隐藏（`visible=false`）菜单沿用原行为不进入候选；展示路径取自完整菜单链，
 * 匹配路径只含可搜节点，禁搜祖先的名称不参与匹配。
 *
 * @param menus 菜单树
 * @returns 搜索候选
 */
export function buildMenuSearchEntries(menus: MenuItem[]): MenuSearchEntry[] {
  const result: MenuSearchEntry[] = [];
  for (const item of flattenMenus(filterQuickMenus(menus ?? []))) {
    const url = item.url || '';
    if (!url || item.visible === false || !isMenuSearchable(item)) continue;
    const chain = findMenuChain(menus, url);
  const nameOf = (node: MenuItem) => translate(node.displayName || node.name);
    const path = chain.length ? chain.map(nameOf).join(' / ') : nameOf(item);
    const searchPath = chain.length ? chain.filter(isMenuSearchable).map(nameOf).join(' / ') : nameOf(item);
    result.push({
      url: url.startsWith('/') ? url : `/${url}`,
      path,
      searchPath: searchPath || nameOf(item),
      pinYin: item.pinYin ?? '',
      initials: item.initials ?? '',
      icon: item.icon,
      name: item.name,
    });
  }
  return result;
}

/**
 * 在搜索候选中按关键字匹配（可搜节点的）路径、拼音与首字母（大小写不敏感），最多返回 limit 项。
 *
 * @param entries 搜索候选
 * @param keyword 关键字；为空返回前 limit 项
 * @param limit 最大条数
 * @returns 命中结果
 */
export function searchMenuEntries(entries: MenuSearchEntry[], keyword: string, limit = 30): MenuSearchEntry[] {
  const text = (keyword ?? '').trim().toLowerCase();
  const list = !text
    ? entries
    : entries.filter((item) => `${item.searchPath} ${item.pinYin} ${item.initials}`.toLowerCase().includes(text));
  return list.slice(0, limit);
}

/**
 * 归一化站内菜单/路由地址：兼容历史 ASP.NET 根路径前缀（`~/` 与 `/~/`）、补前导斜杠。
 *
 * 不做大小写转换，供真实跳转使用；仅解析站内路径，`http(s)://` 原样返回。
 *
 * @param value 菜单或快捷入口地址
 * @returns 可用于路由跳转的站内地址
 */
export function normalizeRouteUrl(value?: string | null): string {
  let text = (value ?? '').trim();
  if (!text) return '';
  if (/^https?:\/\//i.test(text)) return text;
  if (text.startsWith('/~/')) text = text.slice(3);
  else if (text.startsWith('~/')) text = text.slice(2);
  if (!text.startsWith('/')) text = `/${text}`;
  return text;
}

/** 归一化菜单/路由 URL（用于匹配）：小写、去尾斜杠、兼容 `~/` 前缀与相对路径 */
function normalizeUrl(value?: string | null): string {
  const text = normalizeRouteUrl(value).toLowerCase().replace(/\/+$/, '');
  if (!text) return '';
  return text;
}

/**
 * 菜单树节点。
 *
 * 后端 `/Cube/MenuTree` 会额外下发菜单描述 `remark` 与搜索开关 `searchable`，
 * 共享包 0.2.0 的 MenuItem 尚未声明这两个字段，这里用交叉类型补齐，避免为了展示字段升级依赖。
 */
export type MenuNode = MenuItem & {
  /** 菜单描述（列表页头右侧） */
  remark?: string;
  /** 是否参与菜单搜索；仅显式 false 排除，缺省参与 */
  searchable?: boolean;
};

/**
 * 按 URL 精确查找菜单节点（只比较完整路径，不做前缀匹配）。
 *
 * 同一 URL 可能同时存在隐藏与可见菜单，优先返回可见项，避免隐藏菜单排在前面时抢占。
 * 列表页头还需要嵌套/别名的旧前缀兜底，见 `findMenuForPageHeader`；
 * 其他交互（面包屑、标签、菜单权限）继续使用 `findMenuChain` / `findMenuByUrl`。
 *
 * @param menus 菜单树
 * @param url 当前路径
 * @returns 精确命中的菜单项；未命中返回 undefined
 */
export function findMenuByExactUrl(menus: MenuItem[], url: string): MenuNode | undefined {
  const target = normalizeUrl(url);
  if (!target) return undefined;
  const matches: MenuNode[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      if (normalizeUrl(item.url) === target) matches.push(item as MenuNode);
      if (item.children?.length) walk(item.children as MenuItem[]);
    }
  };
  walk(menus ?? []);
  return matches.find((item) => item.visible !== false) ?? matches[0];
}

/**
 * 列表页头专用菜单匹配：先精确匹配，再按最长菜单 URL 前缀兜底。
 *
 * 嵌套页（如 `/Admin/TenantUser/Manage`）或别名列表页可能没有独立菜单，需要回退到
 * 最长前缀的父菜单；该规则只供页头使用，不改变菜单高亮、面包屑、标签和权限所用的
 * 原有匹配逻辑。同一长度优先可见菜单。
 *
 * @param menus 菜单树
 * @param url 当前路径
 * @returns 页头展示用的菜单项；精确与前缀均未命中时返回 undefined
 */
export function findMenuForPageHeader(menus: MenuItem[], url: string): MenuNode | undefined {
  const exact = findMenuByExactUrl(menus, url);
  if (exact) return exact;

  const target = normalizeUrl(url);
  if (!target) return undefined;
  const matches: MenuNode[] = [];
  const walk = (items: MenuItem[]) => {
    for (const item of items) {
      const menuUrl = normalizeUrl(item.url);
      if (menuUrl && target.startsWith(`${menuUrl}/`)) matches.push(item as MenuNode);
      if (item.children?.length) walk(item.children as MenuItem[]);
    }
  };
  walk(menus ?? []);
  matches.sort((a, b) => {
    const diff = normalizeUrl(b.url).length - normalizeUrl(a.url).length;
    return diff || Number(a.visible === false) - Number(b.visible === false);
  });
  return matches[0];
}

/** 菜单显示名：displayName 与 name 分别去空白后优先 displayName，纯空白 displayName 回退 name */
export function menuTitleOf(item?: MenuNode | null): string {
  const displayName = (item?.displayName ?? '').trim();
  return translate(displayName || (item?.name ?? '').trim());
}

/** 菜单描述：缺失或纯空白时返回空串，由页面决定不渲染 */
export function menuRemarkOf(item?: MenuNode | null): string {
  return (item?.remark ?? '').trim();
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
