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

/**
 * 当前用户是否存在可切换的租户目标。
 *
 * 与壳层租户切换器共用口径：多租户开启，且除当前租户外还有其他租户，
 * 或系统管理员当前位于租户内可返回管理后台。
 *
 * @param info 当前用户信息
 * @returns 是否可切换租户
 */
export interface TenantSwitchSource {
  /** 是否开启多租户 */
  enableTenant?: boolean;
  /** 当前租户编号，0=管理后台 */
  tenantId?: number;
  /** 是否系统管理员 */
  isSystemAdmin?: boolean;
  /** 本人所属租户列表 */
  tenants?: Array<{ id?: number }> | null;
}

export function canSwitchTenant(info?: TenantSwitchSource | null): boolean {
  if (!info || info.enableTenant !== true) return false;
  const current = info.tenantId ?? 0;
  const tenants = info.tenants ?? [];
  if (tenants.some((item) => item?.id !== current)) return true;
  return info.isSystemAdmin === true && current !== 0;
}
