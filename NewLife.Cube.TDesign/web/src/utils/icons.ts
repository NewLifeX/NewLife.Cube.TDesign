/**
 * 图标映射：后端菜单/字段保存的是 FontAwesome 等图标名，
 * 皮肤内统一映射到 TDesign 图标组件；无法识别时回退通用图标。
 */
import type { Component } from 'vue';
import {
  AppIcon,
  AttachIcon,
  BookIcon,
  Building1Icon,
  CalendarIcon,
  ChartBarIcon,
  ChartIcon,
  ChartLineIcon,
  ControlPlatformIcon,
  DashboardIcon,
  DataBaseIcon,
  DesktopIcon,
  EarthIcon,
  EllipsisIcon,
  FileIcon,
  FolderIcon,
  HistoryIcon,
  HomeIcon,
  LockOnIcon,
  MailIcon,
  MapIcon,
  MenuIcon,
  NotificationIcon,
  SecuredIcon,
  SettingIcon,
  StarIcon,
  TableIcon,
  TimeIcon,
  TranslateIcon,
  UserIcon,
  UsergroupIcon,
  ViewListIcon,
  ViewModuleIcon,
} from 'tdesign-icons-vue-next';

/** 规范化名称 → TDesign 组件 */
const ICON_MAP: Record<string, Component> = {
  app: AppIcon,
  apps: AppIcon,
  area: MapIcon,
  map: MapIcon,
  attachment: AttachIcon,
  book: BookIcon,
  building: Building1Icon,
  calendar: CalendarIcon,
  chart: ChartIcon,
  'chart-bar': ChartBarIcon,
  'chart-line': ChartLineIcon,
  cron: CalendarIcon,
  dashboard: DashboardIcon,
  database: DataBaseIcon,
  desktop: DesktopIcon,
  earth: EarthIcon,
  globe: EarthIcon,
  ellipsis: EllipsisIcon,
  file: FileIcon,
  folder: FolderIcon,
  history: HistoryIcon,
  home: HomeIcon,
  list: ViewListIcon,
  lock: LockOnIcon,
  mail: MailIcon,
  email: MailIcon,
  menu: MenuIcon,
  notification: NotificationIcon,
  bell: NotificationIcon,
  operation: ControlPlatformIcon,
  secured: SecuredIcon,
  shield: SecuredIcon,
  role: SecuredIcon,
  setting: SettingIcon,
  settings: SettingIcon,
  star: StarIcon,
  table: TableIcon,
  tenant: Building1Icon,
  time: TimeIcon,
  clock: TimeIcon,
  translate: TranslateIcon,
  language: TranslateIcon,
  user: UserIcon,
  'user-group': UsergroupIcon,
  users: UsergroupIcon,
  widget: ViewModuleIcon,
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

/**
 * Element Plus / 语义别名 → 语义键。
 *
 * 数据库菜单 Icon 字段当前以 Element Plus 组件名为主（`User`、`Monitor`、`DataBoard`…），
 * 部分菜单直接写实体语义名（`Role`、`CronJob`、`Tenant`…），统一在这里归一。
 */
const ALIAS_MAP: Record<string, string> = {
  // Element Plus 组件名
  monitor: 'desktop',
  userfilled: 'user-group',
  circleplus: 'role',
  operation: 'operation',
  databoard: 'database',
  odometer: 'dashboard',
  dataline: 'area',
  document: 'file',
  homefilled: 'home',
  files: 'folder',
  timer: 'history',
  tools: 'setting',
  // 实体语义名
  cronjob: 'cron',
  db: 'database',
  lov: 'operation',
  log: 'history',
  logs: 'history',
};

/** 图标选择器候选（保存值即 TDesign 名称） */
export const ICON_OPTIONS: string[] = [
  'home',
  'dashboard',
  'desktop',
  'app',
  'user',
  'user-group',
  'role',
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
  'history',
  'book',
  'secured',
  'lock',
  'earth',
  'translate',
  'database',
  'mail',
  'notification',
  'area',
  'attachment',
  'widget',
  'tenant',
];

/**
 * 规范化图标名：去 icon-/fa- 前缀、去分隔符后查表。
 *
 * @param name 保存的图标名（fa-* / icon-* / Element Plus 名 / TDesign 名称）
 * @returns 语义键；未识别返回空串
 */
export function normalizeIconName(name?: string | null): string {
  const raw = (name ?? '').trim();
  if (!raw) return '';
  const text = raw.toLowerCase();
  if (FA_MAP[text]) return FA_MAP[text];
  // fa-solid fa-users / fas fa-cog 之类多 class 写法取最后一段
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (FA_MAP[last]) return FA_MAP[last];
  }
  const key = text
    .replace(/^el-icon-/, '')
    .replace(/^icon-/, '')
    .replace(/^fa-/, '')
    .replace(/[\s_-]+/g, '');
  if (ALIAS_MAP[key]) return ALIAS_MAP[key];
  if (ICON_MAP[key]) return key;
  // 驼峰名（UserFilled / DataBoard）拆成连字符写法再查一次
  const dashed = raw
    .replace(/^el-icon-/i, '')
    .replace(/^icon-/i, '')
    .replace(/^fa-/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[\s_]+/g, '-')
    .toLowerCase();
  if (ICON_MAP[dashed]) return dashed;
  if (ALIAS_MAP[dashed]) return ALIAS_MAP[dashed];
  return '';
}

/**
 * 解析图标名对应的 TDesign 组件。
 *
 * @param name 保存的图标名（fa-* / icon-* / Element Plus 名 / TDesign 名称）
 * @returns 组件；未识别返回 undefined
 */
export function resolveIconComponent(name?: string | null): Component | undefined {
  const key = normalizeIconName(name);
  return key ? ICON_MAP[key] : undefined;
}

/** 兜底图标：未识别名称统一用省略号，避免与任何已映射图标撞车 */
export const FALLBACK_ICON: Component = EllipsisIcon;

/** 候选图标列表（用于图标选择器） */
export function iconOptions(): string[] {
  return ICON_OPTIONS;
}
