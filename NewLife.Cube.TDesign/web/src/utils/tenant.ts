/**
 * 多租户标识持久化。
 *
 * 登录/接口请求通过 X-Tenant 头传递租户编码；站点开启多租户时由登录页或用户菜单维护。
 */
const STORAGE_KEY = 'cube.tdesign.tenant';

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** 读取租户编码 */
export function loadTenant(): string {
  const store = storage();
  if (!store) return '';
  try {
    return store.getItem(STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

/** 保存租户编码 */
export function saveTenant(code: string): void {
  const store = storage();
  if (!store) return;
  try {
    if (code) store.setItem(STORAGE_KEY, code);
    else store.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** 附加到 API 请求的租户头 */
export function tenantHeaders(): Record<string, string> {
  const code = loadTenant();
  return code ? { 'X-Tenant': code } : {};
}
