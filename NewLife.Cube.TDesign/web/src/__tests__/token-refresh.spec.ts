import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acceptLoginSession,
  applySsoTokens,
  clearTokenRefreshSession,
  createTokenRefreshPolicy,
  extractRefreshToken,
  getRefreshGeneration,
  getRefreshToken,
  getRefreshUserName,
  isRefreshSessionEligible,
  parseAuthFragment,
} from '@/utils/tokenRefresh';

function installStorage() {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('登录刷新会话', () => {
  it('记住登录才授予续期资格，新登录替换旧会话', () => {
    installStorage();
    acceptLoginSession('r1', true, 'tester');
    expect(getRefreshToken()).toBe('r1');
    expect(getRefreshUserName()).toBe('tester');
    expect(isRefreshSessionEligible()).toBe(true);
    const first = getRefreshGeneration();

    acceptLoginSession('r2', false, 'tester');
    expect(getRefreshToken()).toBeNull();
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshGeneration()).not.toBe(first);

    acceptLoginSession('r3', true, '');
    expect(isRefreshSessionEligible()).toBe(false);
  });

  it('退出清理刷新令牌与资格', () => {
    installStorage();
    acceptLoginSession('r1', true, 'tester');
    clearTokenRefreshSession();
    expect(getRefreshToken()).toBeNull();
    expect(isRefreshSessionEligible()).toBe(false);
    expect(getRefreshUserName()).toBeNull();
  });

  it('读取三种命名的刷新令牌', () => {
    expect(extractRefreshToken({ refreshToken: 'a' })).toBe('a');
    expect(extractRefreshToken({ refresh_token: 'b' })).toBe('b');
    expect(extractRefreshToken({ RefreshToken: 'c' })).toBe('c');
    expect(extractRefreshToken(null)).toBe('');
  });
});

describe('SSO 回跳片段', () => {
  it('解析访问令牌、刷新令牌与用户名', () => {
    expect(parseAuthFragment('#token=a%2Bb&refresh_token=r%2B1&u=tester')).toEqual({
      token: 'a+b',
      refreshToken: 'r+1',
      userName: 'tester',
    });
    expect(parseAuthFragment('#/home#token=abc')).toEqual({ token: 'abc', refreshToken: null, userName: null });
    expect(parseAuthFragment('#token=x&refresh_token=y')).toEqual({ token: 'x', refreshToken: 'y', userName: null });
  });

  it('带刷新凭据的 SSO 登录建立续期会话，否则只保留访问令牌', () => {
    installStorage();
    const tokenManager = { setToken: vi.fn() };
    applySsoTokens(tokenManager, 'a1', { refreshToken: 'r1', userName: 'sso-user' });
    expect(tokenManager.setToken).toHaveBeenCalledWith('a1');
    expect(getRefreshToken()).toBe('r1');
    expect(isRefreshSessionEligible()).toBe(true);

    applySsoTokens(tokenManager, 'a2', { refreshToken: null, userName: 'sso-user' });
    expect(tokenManager.setToken).toHaveBeenLastCalledWith('a2');
    expect(getRefreshToken()).toBeNull();
    expect(isRefreshSessionEligible()).toBe(false);
  });
});

describe('访问令牌自动续期策略', () => {
  function response(body: unknown, contentType = 'application/json') {
    return {
      ok: true,
      headers: new Headers({ 'content-type': contentType }),
      json: async () => body,
    } as unknown as Response;
  }

  it('刷新成功后更新访问令牌与刷新令牌', async () => {
    installStorage();
    let token = 'old-token';
    const tokenManager = {
      getToken: () => token,
      setToken: vi.fn((next: string) => {
        token = next;
      }),
    };
    const policy = createTokenRefreshPolicy(() => tokenManager);
    expect(policy.isEnabled()).toBe(false);

    acceptLoginSession('r1', true, 'tester');
    expect(policy.isEnabled()).toBe(true);
    const fetchMock = vi.fn(async () =>
      response({ code: 0, data: { accessToken: 'new-token', refreshToken: 'r2', expireIn: 3600 } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await policy.refresh();
    expect(fetchMock).toHaveBeenCalledWith(
      '/Auth/Refresh',
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({ refreshToken: 'r1', userName: 'tester' }),
      }),
    );
    expect(tokenManager.setToken).toHaveBeenCalledWith('new-token', 3600);
    expect(getRefreshToken()).toBe('r2');
  });

  it('无效响应时拒绝且不改写令牌', async () => {
    installStorage();
    let token = 'old-token';
    const tokenManager = {
      getToken: () => token,
      setToken: vi.fn((next: string) => {
        token = next;
      }),
    };
    const policy = createTokenRefreshPolicy(() => tokenManager);
    acceptLoginSession('r1', true, 'tester');
    vi.stubGlobal('fetch', vi.fn(async () => response({ code: 500, message: 'refresh failed' })));

    await expect(policy.refresh()).rejects.toThrow('Invalid refresh response');
    expect(tokenManager.setToken).not.toHaveBeenCalled();
    expect(getRefreshToken()).toBe('r1');
  });

  it('刷新期间会话被撤销时丢弃迟到结果', async () => {
    installStorage();
    let token = 'old-token';
    const tokenManager = {
      getToken: () => token,
      setToken: vi.fn((next: string) => {
        token = next;
      }),
    };
    const policy = createTokenRefreshPolicy(() => tokenManager);
    acceptLoginSession('r1', true, 'tester');
    const pending = Promise.resolve(
      response({ code: 0, data: { accessToken: 'late-token', refreshToken: 'r2' } }),
    );
    vi.stubGlobal('fetch', vi.fn(() => pending));

    const task = policy.refresh();
    clearTokenRefreshSession();
    await expect(task).rejects.toThrow('Refresh session changed');
    expect(tokenManager.setToken).not.toHaveBeenCalled();
  });

  it('会话代次随新登录变化', () => {
    installStorage();
    const policy = createTokenRefreshPolicy(() => ({ getToken: () => null, setToken: vi.fn() }));
    acceptLoginSession('r1', true, 'tester');
    const before = policy.getSessionKey?.();
    acceptLoginSession('r2', true, 'other');
    expect(policy.getSessionKey?.()).not.toBe(before);
  });
});
