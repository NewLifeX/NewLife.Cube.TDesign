/**
 * 登录跳转与回跳地址。
 */
const LOGIN_PATHS = ['/login', '/register', '/forgot-password', '/activate'];

/** 是否认证相关页面（这些页面不参与登录回跳） */
export function isAuthPath(path: string): boolean {
  const target = (path ?? '').split('?')[0].toLowerCase();
  return LOGIN_PATHS.some((item) => target === item || target.startsWith(`${item}/`));
}

/**
 * 解析登录成功后的回跳地址。
 *
 * @param redirect 查询参数 redirect
 * @returns 安全的站内路径，缺省 /home
 */
export function resolveLoginRedirect(redirect?: unknown): string {
  const text = typeof redirect === 'string' ? redirect : '';
  if (!text || !text.startsWith('/') || text.startsWith('//')) return '/home';
  if (isAuthPath(text)) return '/home';
  return text;
}

/** 构造登录页地址（携带当前路径供登录后回跳） */
export function buildLoginLocation(fullPath: string): { path: string; query?: { redirect: string } } {
  if (!fullPath || isAuthPath(fullPath)) return { path: '/login' };
  return { path: '/login', query: { redirect: fullPath } };
}
