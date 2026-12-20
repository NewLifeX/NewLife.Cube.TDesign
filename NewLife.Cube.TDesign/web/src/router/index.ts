import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import DefaultLayout from '@/layouts/default.vue';
import { api } from '@/api';
import { buildLoginLocation, isAuthPath } from '@/utils/redirect';
import { translate } from '@/utils/i18n';

/** 无需登录即可访问的页面 */
const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/activate', '/403', '/429', '/500'];

const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/login/index.vue'),
    meta: { title: '登录' },
  },
  {
    path: '/register',
    name: 'Register',
    component: () => import('@/views/login/register.vue'),
    meta: { title: '注册' },
  },
  {
    path: '/forgot-password',
    name: 'ForgotPassword',
    component: () => import('@/views/login/forgot-password.vue'),
    meta: { title: '重置密码' },
  },
  {
    path: '/activate',
    name: 'Activate',
    component: () => import('@/views/activate/index.vue'),
    meta: { title: '账号激活' },
  },
  {
    path: '/403',
    name: 'Forbidden',
    component: () => import('@/views/error/403.vue'),
    meta: { title: '没有访问权限' },
  },
  {
    path: '/429',
    name: 'TooManyRequests',
    component: () => import('@/views/error/429.vue'),
    meta: { title: '操作过于频繁' },
  },
  {
    path: '/500',
    name: 'ServerError',
    component: () => import('@/views/error/500.vue'),
    meta: { title: '服务暂时不可用' },
  },
  {
    path: '/',
    component: DefaultLayout,
    redirect: '/home',
    children: [
      {
        path: 'home',
        name: 'Home',
        component: () => import('@/views/home/index.vue'),
        meta: { title: '首页' },
      },
      {
        // Cube 菜单「首页」指向 Admin/Index，SPA 的工作台在 /home
        path: 'Admin/Index',
        redirect: '/home',
      },
      {
        path: 'account/profile',
        name: 'Profile',
        component: () => import('@/views/account/profile.vue'),
        meta: { title: '个人资料' },
      },
      {
        path: 'account/security',
        name: 'Security',
        component: () => import('@/views/account/security.vue'),
        meta: { title: '安全设置' },
      },
      {
        path: 'account/tenants',
        name: 'MyTenants',
        component: () => import('@/views/account/tenants.vue'),
        meta: { title: '我的租户' },
      },
      {
        // 租户成员管理：从「我的租户」行进入，tenantId 走查询参数
        path: 'account/tenant-members',
        name: 'TenantMembers',
        component: () => import('@/views/account/tenant-members.vue'),
        meta: { title: '成员管理' },
      },
      {
        path: 'notify',
        name: 'Notify',
        component: () => import('@/views/notify/index.vue'),
        meta: { title: '消息中心' },
      },
      {
        path: 'admin',
        name: 'AdminHub',
        component: () => import('@/views/admin/index.vue'),
        meta: { title: '系统管理' },
      },
      {
        path: 'admin/role-permission',
        name: 'RolePermission',
        component: () => import('@/views/admin/role-permission.vue'),
        meta: { title: '角色权限树' },
      },
      {
        path: 'admin/user-roles',
        name: 'UserRoles',
        component: () => import('@/views/admin/user-roles.vue'),
        meta: { title: '用户角色分配' },
      },
      {
        path: 'admin/settings',
        name: 'SettingsCenter',
        component: () => import('@/views/admin/settings.vue'),
        meta: { title: '设置中心' },
      },
      {
        path: 'admin/files',
        name: 'FileManager',
        component: () => import('@/views/admin/files.vue'),
        meta: { title: '文件管理' },
      },
      {
        path: 'admin/special',
        name: 'SpecialPages',
        component: () => import('@/views/admin/special.vue'),
        meta: { title: '特殊页入口' },
      },
      {
        path: 'admin/tools',
        name: 'SystemTools',
        component: () => import('@/views/admin/tools.vue'),
        meta: { title: '系统工具' },
      },
      {
        path: 'admin/notification-send',
        name: 'NotificationSend',
        component: () => import('@/views/admin/notification-send.vue'),
        meta: { title: '通知发送' },
      },
      {
        // 用户详情（系统管理员查看指定用户）：`/Detail?Id=` 与 `/Detail/:id` 两种深链都支持
        path: 'Admin/User/Detail',
        name: 'AdminUserDetail',
        component: () => import('@/views/admin/user-detail.vue'),
        meta: { title: '用户详情' },
      },
      {
        path: 'Admin/User/Detail/:id',
        name: 'AdminUserDetailById',
        component: () => import('@/views/admin/user-detail.vue'),
        meta: { title: '用户详情' },
      },
      {
        // 编辑入口仍激活“资料详情”导航项；当前皮肤以只读详情承接，避免落到无 /meta 的降级页
        path: 'Admin/User/Edit',
        name: 'AdminUserEdit',
        component: () => import('@/views/admin/user-detail.vue'),
        meta: { title: '用户详情' },
      },
      {
        // 服务器信息无法由 /meta 表达（会话、缓存、进程模块与程序集），整页自定义
        path: 'Admin/Index/Main',
        name: 'AdminServerInfo',
        component: () => import('@/views/admin/server.vue'),
        meta: { title: '服务器信息' },
      },
      {
        path: ':type+',
        name: 'DynamicPage',
        component: () => import('@/views/dynamic/DynamicPage.vue'),
        meta: { title: '动态页面' },
      },
    ],
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('@/views/error/404.vue'),
    meta: { title: '页面不存在' },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  if (isAuthPath(to.path) || PUBLIC_PATHS.includes(to.path)) return true;
  if (!api.tokenManager.getToken()) return buildLoginLocation(to.fullPath);
  return true;
});

router.afterEach((to) => {
  const title = translate((to.meta.title as string) || '');
  document.title = title ? `${title} - 魔方` : '魔方';
});

export default router;
