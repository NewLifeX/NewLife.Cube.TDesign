/**
 * 图标映射：后端菜单/字段保存的是 FontAwesome 等图标名，
 * 皮肤内统一映射到 TDesign 图标组件；无法识别时回退通用图标。
 */
import type { Component } from 'vue';
import {
  AppIcon,
  BookIcon,
  CalendarIcon,
  ChartBarIcon,
  ChartIcon,
  ChartLineIcon,
  DashboardIcon,
  DataBaseIcon,
  EarthIcon,
  FileIcon,
  FolderIcon,
  HomeIcon,
  LockOnIcon,
  MailIcon,
  NotificationIcon,
  SecuredIcon,
  SettingIcon,
  TableIcon,
  TimeIcon,
  TranslateIcon,
  UserIcon,
  UsergroupIcon,
  ViewListIcon,
} from 'tdesign-icons-vue-next';

/** 规范化名称 → TDesign 组件 */
const ICON_MAP: Record<string, Component> = {
  app: AppIcon,
  apps: AppIcon,
  book: BookIcon,
  calendar: CalendarIcon,
  'chart-bar': ChartBarIcon,
  chart: ChartIcon,
  'chart-line': ChartLineIcon,
  dashboard: DashboardIcon,
  database: DataBaseIcon,
  earth: EarthIcon,
  globe: EarthIcon,
  file: FileIcon,
  folder: FolderIcon,
  home: HomeIcon,
  lock: LockOnIcon,
  mail: MailIcon,
  email: MailIcon,
  notification: NotificationIcon,
  bell: NotificationIcon,
  secured: SecuredIcon,
  shield: SecuredIcon,
  setting: SettingIcon,
  settings: SettingIcon,
  table: TableIcon,
  time: TimeIcon,
  clock: TimeIcon,
  translate: TranslateIcon,
  language: TranslateIcon,
  user: UserIcon,
  'user-group': UsergroupIcon,
  users: UsergroupIcon,
  list: ViewListIcon,
};

/** FontAwesome → TDesign 名称（后端菜单 icon 多为 fa-*） */
const FA_MAP: Record<string, string> = {
  'fa-home': 'home',
  'fa-dashboard': 'dashboard',
  'fa-user': 'user',
  'fa-users': 'user-group',
  'fa-user-group': 'user-group',
  'fa-cog': 'setting',
  'fa-cogs': 'setting',
  'fa-gear': 'setting',
  'fa-gears': 'setting',
  'fa-table': 'table',
  'fa-list': 'list',
  'fa-file': 'file',
  'fa-folder': 'folder',
  'fa-chart': 'chart',
  'fa-bar-chart': 'chart-bar',
  'fa-line-chart': 'chart-line',
  'fa-calendar': 'calendar',
  'fa-clock': 'time',
  'fa-book': 'book',
  'fa-shield': 'secured',
  'fa-lock': 'lock',
  'fa-globe': 'earth',
  'fa-language': 'translate',
  'fa-database': 'database',
  'fa-envelope': 'mail',
  'fa-bell': 'notification',
  'fa-cube': 'app',
  'fa-apps': 'app',
};

/** 图标选择器候选（保存值即 TDesign 名称） */
export const ICON_OPTIONS: string[] = [
  'home',
  'dashboard',
  'app',
  'user',
  'user-group',
  'setting',
  'list',
  'table',
  'file',
  'folder',
  'chart',
  'chart-bar',
  'chart-line',
  'calendar',
  'time',
  'book',
  'secured',
  'lock',
  'earth',
  'translate',
  'database',
  'mail',
  'notification',
];

/**
 * 规范化图标名：去掉 icon-/fa- 前缀后查表。
 *
 * @param name 保存的图标名（fa-* / icon-* / TDesign 名称）
 * @returns 规范化名称；空值返回空串
 */
export function normalizeIconName(name?: string | null): string {
  const text = (name ?? '').trim().toLowerCase();
  if (!text) return '';
  if (FA_MAP[text]) return FA_MAP[text];
  if (text.startsWith('icon-')) {
    const key = text.substring(5);
    return ICON_MAP[key] ? key : '';
  }
  return ICON_MAP[text] ? text : '';
}

/**
 * 解析图标名对应的 TDesign 组件。
 *
 * @param name 保存的图标名（fa-* / icon-* / TDesign 名称）
 * @returns 组件；未识别返回 undefined
 */
export function resolveIconComponent(name?: string | null): Component | undefined {
  const key = normalizeIconName(name);
  return key ? ICON_MAP[key] : undefined;
}

/** 候选图标列表（用于图标选择器） */
export function iconOptions(): string[] {
  return ICON_OPTIONS;
}
