import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import DefaultLayout from '@/layouts/default.vue';
import { api } from '@/api';
import { buildLoginLocation, isAuthPath } from '@/utils/redirect';

/** 无需登录即可访问的页面 */
const PUBLIC_PATHS = ['/login', '/register', '/forgot-password', '/activate', '/403'];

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
  const title = (to.meta.title as string) || '';
  document.title = title ? `${title} - 魔方` : '魔方';
});

export default router;
