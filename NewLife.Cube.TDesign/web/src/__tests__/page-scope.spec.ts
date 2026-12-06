import { afterEach, describe, expect, it } from 'vitest';
import {
  applyPageRequestScope,
  capturePageRequestScope,
  clearPageRequestScope,
  getPageRequestScope,
  isCurrentPageRequestScope,
  isPageRequest,
  isSamePageRequestScope,
  isTenantUserScopePath,
  normalizePagePath,
  normalizeTenantId,
  scopeRequestConfig,
  setPageRequestScope,
} from '@/utils/pageScope';

afterEach(() => clearPageRequestScope());

describe('normalizeTenantId', () => {
  it('接受正整数与数字字符串，数组取首项', () => {
    expect(normalizeTenantId(12)).toBe(12);
    expect(normalizeTenantId(' 12 ')).toBe(12);
    expect(normalizeTenantId(['34', '56'])).toBe(34);
  });

  it('空值、0、负数、小数与非法文本视为未提供', () => {
    expect(normalizeTenantId(undefined)).toBeUndefined();
    expect(normalizeTenantId(null)).toBeUndefined();
    expect(normalizeTenantId('')).toBeUndefined();
    expect(normalizeTenantId('  ')).toBeUndefined();
    expect(normalizeTenantId(0)).toBeUndefined();
    expect(normalizeTenantId('-3')).toBeUndefined();
    expect(normalizeTenantId('1.5')).toBeUndefined();
    expect(normalizeTenantId('abc')).toBeUndefined();
  });
});

describe('normalizePagePath / isPageRequest', () => {
  it('去掉协议、主机、/api 前缀、查询串和尾斜杠', () => {
    expect(normalizePagePath('/api/Admin/TenantUser?tenantId=1')).toBe('/Admin/TenantUser');
    expect(normalizePagePath('http://cube.local/api/Admin/TenantUser/')).toBe('/Admin/TenantUser');
    expect(normalizePagePath('Admin/TenantUser')).toBe('/Admin/TenantUser');
  });

  it('只匹配页面本身及其子路径', () => {
    expect(isPageRequest('/api/Admin/TenantUser', '/Admin/TenantUser')).toBe(true);
    expect(isPageRequest('/api/Admin/TenantUser/meta', '/Admin/TenantUser')).toBe(true);
    expect(isPageRequest('/api/Admin/TenantUser/12?x=1', '/Admin/TenantUser')).toBe(true);
    expect(isPageRequest('/api/Admin/TenantUserOnline', '/Admin/TenantUser')).toBe(false);
    expect(isPageRequest('/api/Admin/User', '/Admin/TenantUser')).toBe(false);
  });

  it('成员路由识别按现有契约忽略大小写与尾斜杠', () => {
    expect(isTenantUserScopePath('/Admin/TenantUser')).toBe(true);
    expect(isTenantUserScopePath('/admin/tenantuser/')).toBe(true);
    expect(isTenantUserScopePath('/ADMIN/TENANTUSER')).toBe(true);
    expect(isTenantUserScopePath('/Admin/Tenant')).toBe(false);
    expect(isPageRequest('/api/admin/tenantuser/meta', '/Admin/TenantUser')).toBe(true);
  });
});

describe('applyPageRequestScope', () => {
  it('未设置作用域或没有 tenantId 时不改请求', () => {
    const config = { url: '/api/Admin/TenantUser', params: { q: 'a' } };
    expect(applyPageRequestScope(config)).toBe(config);
    expect(config.params).toEqual({ q: 'a' });

    setPageRequestScope('/Admin/TenantUser', {});
    const scoped = { url: '/api/Admin/TenantUser', params: { q: 'a' } };
    applyPageRequestScope(scoped);
    expect(scoped.params).toEqual({ q: 'a' });
  });

  it('给列表、元数据、详情和导出等页面请求附加 tenantId', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    for (const url of [
      '/api/Admin/TenantUser',
      '/api/Admin/TenantUser/meta',
      '/api/Admin/TenantUser/7',
      '/api/Admin/TenantUser/export?format=Csv',
    ]) {
      const config: { url: string; params?: unknown } = { url, params: { q: 'a' } };
      applyPageRequestScope(config);
      expect(config.params).toEqual({ q: 'a', tenantId: 11 });
    }
  });

  it('保留原参数并以路由 tenantId 覆盖搜索参数中的同名字段', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 22 });
    const config = { url: '/api/Admin/TenantUser', params: { pageIndex: 2, tenantId: 11 } };
    applyPageRequestScope(config);
    expect(config.params).toEqual({ pageIndex: 2, tenantId: 22 });
  });

  it('无参数请求补上 tenantId，URLSearchParams 也能合并', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 33 });
    const empty: { url: string; params?: unknown } = { url: '/api/Admin/TenantUser/charts' };
    applyPageRequestScope(empty);
    expect(empty.params).toEqual({ tenantId: 33 });

    const search = new URLSearchParams({ q: 'b' });
    const config: { url: string; params?: unknown } = { url: '/api/Admin/TenantUser', params: search };
    applyPageRequestScope(config);
    expect(config.params).toBeInstanceOf(URLSearchParams);
    expect((config.params as URLSearchParams).get('tenantId')).toBe('33');
    expect((config.params as URLSearchParams).get('q')).toBe('b');
  });

  it('租户成员页剔除所有 TenantId 大小写变体，只保留路由 tenantId', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 5 });
    const config = {
      url: '/api/Admin/TenantUser',
      params: { TenantId: 9, tenantid: 8, TENANTID: 7, q: 'a', pageIndex: 2, sort: 'Name' },
    };
    applyPageRequestScope(config);
    expect(config.params).toEqual({ q: 'a', pageIndex: 2, sort: 'Name', tenantId: 5 });
    expect(Object.keys(config.params).filter((key) => key.toLowerCase() === 'tenantid')).toEqual(['tenantId']);

    const search = new URLSearchParams({ TenantId: '9', tenantid: '8', q: 'a' });
    const urlConfig = { url: '/api/Admin/TenantUser', params: search };
    applyPageRequestScope(urlConfig);
    const merged = urlConfig.params as URLSearchParams;
    expect(Object.fromEntries(merged.entries())).toEqual({ q: 'a', tenantId: '5' });
    expect([...merged.keys()].filter((key) => key.toLowerCase() === 'tenantid')).toEqual(['tenantId']);

    const explicit = scopeRequestConfig(
      { url: '/api/Admin/TenantUser', params: { TenantId: 9, q: 'a' } },
      { path: '/Admin/TenantUser', query: { tenantId: 5 } },
    );
    applyPageRequestScope(explicit);
    expect(explicit.params).toEqual({ q: 'a', tenantId: 5 });
  });

  it('其他实体页保留原有 TenantId 筛选，且不额外注入 URL tenantId', () => {
    setPageRequestScope('/Admin/User', { tenantId: 5 });
    const implicit = { url: '/api/Admin/User', params: { TenantId: 9, Name: 'x' } };
    applyPageRequestScope(implicit);
    expect(implicit.params).toEqual({ TenantId: 9, Name: 'x' });

    const explicit = scopeRequestConfig(
      { url: '/api/Admin/User', params: { TenantId: 9, Name: 'x' } },
      { path: '/Admin/User', query: { tenantId: 5 } },
    );
    applyPageRequestScope(explicit);
    expect(explicit.params).toEqual({ TenantId: 9, Name: 'x' });
    expect(Object.keys(explicit.params).filter((key) => key.toLowerCase() === 'tenantid')).toEqual(['TenantId']);
  });

  it('成员路由大小写混用时仍剔除 TenantId 变体并只保留唯一路由 tenantId', () => {
    setPageRequestScope('/admin/tenantuser', { tenantId: 5 });
    const config = {
      url: '/api/Admin/TenantUser',
      params: { TenantId: 9, TENANTID: 8, tenantId: 7, q: 'a' },
    };
    applyPageRequestScope(config);
    expect(config.params).toEqual({ q: 'a', tenantId: 5 });
    expect(Object.keys(config.params).filter((key) => key.toLowerCase() === 'tenantid')).toEqual(['tenantId']);
  });
  it('页面路径为 /Cube 时不向 /Cube/MenuTree 等服务接口注入 tenantId', () => {
    setPageRequestScope('/Cube', { tenantId: 11 });
    const service = { url: '/Cube/MenuTree', params: {} };
    applyPageRequestScope(service);
    expect(service.params).toEqual({});

    const site = { url: '/Cube/Site', params: { x: 1 } };
    applyPageRequestScope(site);
    expect(site.params).toEqual({ x: 1 });

    // 无显式快照时 /Cube 不是允许自动透传的实际页面，实体请求也不注入
    const entity = { url: '/api/Cube/App', params: {} };
    applyPageRequestScope(entity);
    expect(entity.params).toEqual({});

    // 普通实体页即使有显式快照也不注入路由租户作用域
    const explicitConfig = scopeRequestConfig({ url: '/api/Cube/App', params: {} }, capturePageRequestScope());
    applyPageRequestScope(explicitConfig);
    expect(explicitConfig.params).toEqual({});
  });

  it('不影响其他实体页与跨路径请求', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    const other = { url: '/api/Admin/User', params: { q: 'a' } };
    applyPageRequestScope(other);
    expect(other.params).toEqual({ q: 'a' });

    const prefix = { url: '/api/Admin/TenantUserOnline', params: { q: 'a' } };
    applyPageRequestScope(prefix);
    expect(prefix.params).toEqual({ q: 'a' });
  });

  it('同路由切换 tenantId 后立即使用新值，清空后不再沿用旧租户', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    expect(getPageRequestScope()?.query.tenantId).toBe(11);

    setPageRequestScope('/Admin/TenantUser', { tenantId: 22 });
    const config = { url: '/api/Admin/TenantUser', params: {} };
    applyPageRequestScope(config);
    expect(config.params).toEqual({ tenantId: 22 });

    setPageRequestScope('/Admin/TenantUser', { tenantId: undefined });
    const cleared = { url: '/api/Admin/TenantUser', params: {} };
    applyPageRequestScope(cleared);
    expect(cleared.params).toEqual({});
  });

  it('只清除匹配路径的作用域，避免旧页面卸载清掉新页面设置', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    clearPageRequestScope('/Admin/User');
    expect(getPageRequestScope()?.query.tenantId).toBe(11);

    clearPageRequestScope('/Admin/TenantUser');
    expect(getPageRequestScope()).toBeNull();
  });
});
describe('作用域快照', () => {
  it('捕获后不受后续切换租户影响', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    const snapshot = capturePageRequestScope();
    setPageRequestScope('/Admin/TenantUser', { tenantId: 22 });

    expect(snapshot).toEqual({ path: '/Admin/TenantUser', query: { tenantId: 11 } });
    expect(isSamePageRequestScope(snapshot, getPageRequestScope())).toBe(false);
    expect(isCurrentPageRequestScope(snapshot)).toBe(false);
    expect(isCurrentPageRequestScope(getPageRequestScope())).toBe(true);
  });

  it('显式绑定快照的请求不会被全局新作用域覆盖', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 11 });
    const snapshot = capturePageRequestScope();
    setPageRequestScope('/Admin/TenantUser', { tenantId: 22 });

    const config = scopeRequestConfig({ url: '/api/Admin/TenantUser', params: {} }, snapshot);
    applyPageRequestScope(config);
    expect(config.params).toEqual({ tenantId: 11 });

    const current = { url: '/api/Admin/TenantUser', params: {} };
    applyPageRequestScope(current);
    expect(current.params).toEqual({ tenantId: 22 });
  });

  it('显式空作用域不附加 tenantId', () => {
    setPageRequestScope('/Admin/TenantUser', { tenantId: 22 });
    const config = scopeRequestConfig({ url: '/api/Admin/TenantUser', params: { q: 'a' } }, null);
    applyPageRequestScope(config);
    expect(config.params).toEqual({ q: 'a' });
  });

  it('路径或租户不同均视为不同作用域', () => {
    expect(isSamePageRequestScope(
      { path: '/Admin/TenantUser', query: { tenantId: 11 } },
      { path: '/Admin/TenantUser', query: { tenantId: 22 } },
    )).toBe(false);
    expect(isSamePageRequestScope(
      { path: '/Admin/TenantUser', query: { tenantId: 11 } },
      { path: '/Admin/User', query: { tenantId: 11 } },
    )).toBe(false);
    expect(isSamePageRequestScope(null, null)).toBe(true);
  });
});
