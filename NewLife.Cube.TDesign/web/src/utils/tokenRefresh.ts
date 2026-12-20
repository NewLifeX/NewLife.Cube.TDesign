/**
 * 访问令牌自动续期（对齐最新 Vue 皮肤）。
 *
 * - 勾选「记住登录状态」的密码登录、验证码登录，以及带 refresh_token 与 u 的 SSO 回跳，
 *   才具备自动续期资格；退出、换用户或取消记住后，迟到的刷新结果不得复活旧会话。
 * - 401 后由共享 `createCubeApi` 的 tokenRefresh 策略调用本文件的 refresh()，
 *   成功后共享层会重放原请求一次。
 * - 刷新令牌只存在于浏览器 localStorage；访问令牌仍由共享 TokenManager 管理。
 */
import type { TokenManager, TokenRefreshOptions } from '@newlifex/cube';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';

const REMEMBER_KEY = 'cube.tdesign.rememberLogin';
const ELIGIBLE_KEY = 'cube.tdesign.tokenRefreshEligible';
const USER_KEY = 'cube.tdesign.tokenRefreshUser';
const REFRESH_KEY = 'cube.tdesign.refreshToken';

/** 刷新会话代次：每次新登录/撤销会话自增，用于丢弃迟到的刷新响应 */
let generation = 0;

function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function remove(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** 是否勾选过「记住登录状态」 */
export function getRememberLogin(): boolean {
  return read(REMEMBER_KEY) === 'true';
}

/** 撤销自动续期资格（不改变「记住」偏好，也不删除刷新令牌） */
export function revokeRefreshSession(): void {
  generation += 1;
  remove(ELIGIBLE_KEY);
  remove(USER_KEY);
}

/**
 * 更新「记住登录状态」偏好；取消勾选立即撤销续期资格。
 *
 * @param remember 是否记住
 */
export function setRememberLogin(remember: boolean): void {
  if (remember) write(REMEMBER_KEY, 'true');
  else {
    write(REMEMBER_KEY, 'false');
    revokeRefreshSession();
  }
}

/**
 * 授予/撤销当前会话的续期资格。
 *
 * @param remember 是否记住
 * @param userName 用于刷新的用户名
 */
export function rememberLoginSession(remember: boolean, userName?: string): void {
  setRememberLogin(remember);
  if (!remember) return;
  write(ELIGIBLE_KEY, 'true');
  if (userName) write(USER_KEY, userName);
}

/** 读取刷新令牌 */
export function getRefreshToken(): string | null {
  return read(REFRESH_KEY);
}

/** 保存刷新令牌 */
export function setRefreshToken(token: string): void {
  write(REFRESH_KEY, token);
}

/** 删除刷新令牌 */
export function removeRefreshToken(): void {
  remove(REFRESH_KEY);
}

/** 读取刷新用用户名 */
export function getRefreshUserName(): string | null {
  return read(USER_KEY);
}

/** 当前会话是否具备自动续期资格 */
export function isRefreshSessionEligible(): boolean {
  return getRememberLogin() && read(ELIGIBLE_KEY) === 'true';
}

/** 当前刷新会话代次 */
export function getRefreshGeneration(): number {
  return generation;
}

/** 登录响应中可能出现的刷新令牌字段 */
export interface RefreshTokenPayload {
  /** camelCase 刷新令牌 */
  refreshToken?: string | null;
  /** snake_case 兼容 */
  refresh_token?: string | null;
  /** PascalCase 兼容 */
  RefreshToken?: string | null;
}

/**
 * 读取登录/刷新响应中的刷新令牌。
 *
 * @param data 响应数据
 * @returns 刷新令牌；不存在返回空串
 */
export function extractRefreshToken(data?: RefreshTokenPayload | Record<string, unknown> | null): string {
  const payload = data ?? {};
  const value =
    (payload as RefreshTokenPayload).refreshToken ??
    (payload as RefreshTokenPayload).refresh_token ??
    (payload as RefreshTokenPayload).RefreshToken;
  return typeof value === 'string' ? value : value ? String(value) : '';
}

/**
 * 接受一次成功登录的令牌信息：先撤销旧续期会话，再按是否记住授予新资格。
 *
 * @param refreshToken 刷新令牌
 * @param remember 是否记住登录
 * @param userName 用户名
 */
export function acceptLoginSession(refreshToken: string | null | undefined, remember: boolean, userName?: string | null): void {
  revokeRefreshSession();
  removeRefreshToken();
  const token = (refreshToken || '').trim();
  if (token && remember && userName) {
    setRefreshToken(token);
    rememberLoginSession(true, userName);
  } else {
    setRememberLogin(false);
  }
}

/**
 * 解析 SSO 回跳地址片段中的访问令牌、刷新令牌与用户名。
 *
 * 支持 `#token=...&refresh_token=...&u=...` 以及路由后的认证片段 `#/home#token=...`。
 *
 * @param hash 地址片段（含 #）
 * @returns 三类凭据；缺失为 null
 */
export function parseAuthFragment(hash: string): {
  token: string | null;
  refreshToken: string | null;
  userName: string | null;
} {
  const fragment = (hash || '').split('#').filter(Boolean).pop() || '';
  const query = fragment.includes('?') ? fragment.slice(fragment.indexOf('?') + 1) : fragment;
  const params = new URLSearchParams(query);
  const token = params.get('token');
  const refreshToken = params.get('refresh_token');
  const userName = params.get('u');
  return {
    token: token || null,
    refreshToken: refreshToken || null,
    userName: userName || null,
  };
}

/**
 * 应用 SSO 回跳的访问令牌与可选的刷新会话。
 *
 * @param tokenManager 共享 TokenManager
 * @param token 访问令牌
 * @param fragment 解析后的回跳片段
 */
export function applySsoTokens(
  tokenManager: Pick<TokenManager, 'setToken'>,
  token: string,
  fragment: { refreshToken?: string | null; userName?: string | null },
): void {
  revokeRefreshSession();
  removeRefreshToken();
  tokenManager.setToken(token);
  if (fragment.refreshToken && fragment.userName) {
    setRefreshToken(fragment.refreshToken);
    rememberLoginSession(true, fragment.userName);
  }
}

/** 退出时清理自动续期状态 */
export function clearTokenRefreshSession(): void {
  revokeRefreshSession();
  removeRefreshToken();
}

/**
 * 创建共享 API 使用的续期策略。
 *
 * @param getTokenManager 延迟取得共享 TokenManager（避免模块初始化循环）
 * @returns 共享 TokenRefreshOptions
 */
export function createTokenRefreshPolicy(
  getTokenManager: () => Pick<TokenManager, 'getToken' | 'setToken'>,
): TokenRefreshOptions {
  return {
    isEnabled: () => !!getRefreshToken() && isRefreshSessionEligible(),
    getSessionKey: () => getRefreshGeneration(),
    async refresh(): Promise<void> {
      const tokenManager = getTokenManager();
      const startedGeneration = getRefreshGeneration();
      const previousToken = tokenManager.getToken();
      const refreshToken = getRefreshToken();
      const userName = getRefreshUserName();
      if (!refreshToken || !userName || !isRefreshSessionEligible()) {
        throw new Error('Refresh session unavailable');
      }

      // 使用独立 fetch，避免刷新请求再次触发 401 续期拦截与递归重试。
      const response = await fetch('/Auth/Refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          ...languageHeaders(),
          ...tenantHeaders(),
        },
        body: JSON.stringify({ refreshToken, userName }),
      });
      if (!response.ok) throw new Error('Refresh request failed');
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.toLowerCase().includes('json')) throw new Error('Invalid refresh response');
      const body = (await response.json()) as { code?: number; data?: Record<string, unknown> | null };
      const data = body?.data ?? {};
      const token = data.accessToken ?? data.access_token ?? data.Token;
      const nextRefresh = extractRefreshToken(data);
      if (body?.code !== 0 || typeof token !== 'string' || !token) {
        throw new Error('Invalid refresh response');
      }

      // 退出、换用户、取消记住后，迟到的结果不能复活旧登录。
      if (
        startedGeneration !== getRefreshGeneration() ||
        previousToken !== tokenManager.getToken() ||
        refreshToken !== getRefreshToken() ||
        !isRefreshSessionEligible()
      ) {
        throw new Error('Refresh session changed');
      }

      const expireIn = Number(data.expireIn ?? data.expire_in ?? data.ExpireIn);
      tokenManager.setToken(token, Number.isFinite(expireIn) ? expireIn : undefined);
      if (nextRefresh) setRefreshToken(nextRefresh);
    },
  };
}
