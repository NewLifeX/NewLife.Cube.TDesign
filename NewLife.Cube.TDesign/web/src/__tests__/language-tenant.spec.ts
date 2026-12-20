import { afterEach, describe, expect, it, vi } from 'vitest';
import { applySiteLanguage, locale, setLocale } from '@/utils/i18n';
import { languageHeaders, loadLanguage, saveLanguage } from '@/utils/language';
import { canSwitchTenant, loadTenant, saveTenant, tenantHeaders } from '@/utils/tenant';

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
  locale.value = 'zh-CN';
  vi.unstubAllGlobals();
});

describe('语言偏好', () => {
  it('保存后可读取并附加 Accept-Language', () => {
    installStorage();
    expect(loadLanguage()).toBe('');
    expect(languageHeaders()).toEqual({});
    saveLanguage('en-US');
    expect(loadLanguage()).toBe('en-US');
    expect(languageHeaders()).toEqual({ 'Accept-Language': 'en-US' });
  });

  it('空值清除偏好', () => {
    installStorage();
    saveLanguage('zh-CN');
    saveLanguage('');
    expect(loadLanguage()).toBe('');
  });

  it('无 localStorage 时安全降级', () => {
    expect(loadLanguage()).toBe('');
    expect(() => saveLanguage('en-US')).not.toThrow();
  });

  it('站点默认语言只在没有用户偏好时生效，且不写入用户偏好', () => {
    installStorage();
    applySiteLanguage('en-US');
    expect(locale.value).toBe('en-US');
    expect(loadLanguage()).toBe('');

    applySiteLanguage('de-DE');
    expect(locale.value).toBe('de-DE');

    setLocale('zh-CN');
    applySiteLanguage('en-US');
    expect(locale.value).toBe('zh-CN');
  });
});

describe('多租户标识', () => {
  it('保存后附加 X-Tenant 请求头', () => {
    installStorage();
    expect(loadTenant()).toBe('');
    expect(tenantHeaders()).toEqual({});
    saveTenant('acme');
    expect(loadTenant()).toBe('acme');
    expect(tenantHeaders()).toEqual({ 'X-Tenant': 'acme' });
  });

  it('清空租户后不再附加请求头', () => {
    installStorage();
    saveTenant('acme');
    saveTenant('');
    expect(tenantHeaders()).toEqual({});
  });

  it('多租户且存在其他租户或可返回管理后台时可切换', () => {
    expect(canSwitchTenant(null)).toBe(false);
    expect(canSwitchTenant({ enableTenant: false, tenantId: 2, tenants: [{ id: 2 }, { id: 3 }] })).toBe(false);
    expect(canSwitchTenant({ enableTenant: true, tenantId: 2, tenants: [{ id: 2 }] })).toBe(false);
    expect(canSwitchTenant({ enableTenant: true, tenantId: 2, tenants: [{ id: 2 }, { id: 3 }] })).toBe(true);
    expect(canSwitchTenant({ enableTenant: true, tenantId: 2, tenants: [{ id: 2 }], isSystemAdmin: true })).toBe(true);
    expect(canSwitchTenant({ enableTenant: true, tenantId: 0, tenants: [{ id: 2 }], isSystemAdmin: true })).toBe(true);
  });
});
