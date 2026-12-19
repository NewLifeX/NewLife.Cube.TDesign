import { describe, expect, it } from 'vitest';
import {
  applyUserContextSearch,
  buildUserContextSearch,
  buildUserNavModel,
  isUserContextAllowed,
  parseUserId,
  resolveAccountKey,
  resolveTargetUserId,
  resolveUserRouteKey,
} from '@/utils/userNav';

/** 管理员公共输入：系统管理员 + 多租户开启 + 当前用户 1。 */
const admin = { currentUserId: 1, isSystemAdmin: true, enableTenant: true };

describe('用户编号解析', () => {
  it('接受正整数字符串、数字与数组首项', () => {
    expect(parseUserId(42)).toBe(42);
    expect(parseUserId('42')).toBe(42);
    expect(parseUserId(' 42 ')).toBe(42);
    expect(parseUserId(['7', '8'])).toBe(7);
  });

  it('拒绝 0、负数、小数、科学计数法、十六进制与夹带字符', () => {
    for (const value of [0, -1, '0', '-1', '1.5', '1e3', '0x10', '12abc', '', ' ', null, undefined, NaN, Infinity, true]) {
      expect(parseUserId(value), String(value)).toBe(0);
    }
    expect(parseUserId(Number.MAX_SAFE_INTEGER + 1)).toBe(0);
    expect(parseUserId([])).toBe(0);
    expect(parseUserId([0, 2])).toBe(0);
  });

  it('目标编号优先级：路径参数 id → userId → 仅 Detail/Edit 的 Id/id', () => {
    expect(resolveTargetUserId({ path: '/Admin/User/Detail/8', query: { userId: '9' }, params: { id: '8' } })).toBe(8);
    expect(resolveTargetUserId({ path: '/Admin/UserConnect', query: { userId: '9' }, params: {} })).toBe(9);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { Id: '10' }, params: {} })).toBe(10);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { id: '11' }, params: {} })).toBe(11);
    expect(resolveTargetUserId({ path: '/Admin/User/Edit', query: { Id: '14' }, params: {} })).toBe(14);
    expect(resolveTargetUserId({ path: '/admin/user/detail/', query: { Id: '15' }, params: {} })).toBe(15);
  });

  it('关联列表不把普通记录 id 当用户编号', () => {
    expect(resolveTargetUserId({ path: '/Admin/UserConnect', query: { id: '13' }, params: {} })).toBe(0);
    expect(resolveTargetUserId({ path: '/Admin/UserToken', query: { Id: '13' }, params: {} })).toBe(0);
    expect(resolveTargetUserId({ path: '/Admin/User/Detail', query: { Id: 'abc' }, params: {} })).toBe(0);
  });

  it('识别本人账户与管理员用户路径', () => {
    expect(resolveAccountKey('/account/profile')).toBe('profile');
    expect(resolveAccountKey('/account/security/')).toBe('security');
    expect(resolveAccountKey('/account/tenants')).toBe('tenants');
    expect(resolveAccountKey('/home')).toBeNull();
    expect(resolveUserRouteKey('/Admin/User/Detail')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/User/Detail/12')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/User/Edit')).toBe('basic');
    expect(resolveUserRouteKey('/Admin/UserConnect')).toBe('binds');
    expect(resolveUserRouteKey('/admin/user-token')).toBe('tokens');
    expect(resolveUserRouteKey('/Admin/NotificationRecord')).toBe('notices');
    expect(resolveUserRouteKey('/Admin/User')).toBeNull();
  });
});

describe('本人账户上下文', () => {
  it('多租户开启时显示三项，当前页激活', () => {
    const model = buildUserNavModel({ path: '/account/security', ...admin })!;
    expect(model.kind).toBe('account');
    expect(model.targetId).toBe(0);
    expect(model.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(model.items.map((item) => item.path)).toEqual(['/account/profile', '/account/security', '/account/tenants']);
    expect(model.items.map((item) => item.labelKey)).toEqual(['资料', '账号安全', '我的租户']);
    expect(model.items.filter((item) => item.active).map((item) => item.key)).toEqual(['security']);
    expect(model.items.every((item) => item.query.id === undefined && item.query.userId === undefined)).toBe(true);
  });

  it('enableTenant=false 时隐藏租户项；已在租户页时仍保留', () => {
    const profile = buildUserNavModel({ path: '/account/profile', ...admin, enableTenant: false })!;
    expect(profile.items.map((item) => item.key)).toEqual(['profile', 'security']);

    const tenants = buildUserNavModel({ path: '/account/tenants', ...admin, enableTenant: false })!;
    expect(tenants.items.map((item) => item.key)).toEqual(['profile', 'security', 'tenants']);
    expect(tenants.items.find((item) => item.key === 'tenants')?.active).toBe(true);
  });

  it('本人账户不需要管理员身份，非管理员同样显示', () => {
    const model = buildUserNavModel({ path: '/account/profile', currentUserId: 5, isSystemAdmin: false, enableTenant: false })!;
    expect(model.kind).toBe('account');
    expect(model.items).toHaveLength(2);
  });
});

describe('系统管理员用户上下文', () => {
  it('六项顺序、激活态与目标查询参数', () => {
    const model = buildUserNavModel({ path: '/Admin/User/Detail', query: { Id: '10003' }, ...admin })!;
    expect(model.kind).toBe('user');
    expect(model.targetId).toBe(10003);
    expect(model.items.map((item) => item.key)).toEqual(['basic', 'binds', 'tokens', 'oauth', 'logs', 'notices']);
    expect(model.items.map((item) => item.labelKey)).toEqual(['资料详情', '关联账号', '令牌', 'OAuth 日志', '操作日志', '通知记录']);
    expect(model.items.filter((item) => item.active).map((item) => item.key)).toEqual(['basic']);
    expect(model.items.find((item) => item.key === 'basic')).toMatchObject({ path: '/Admin/User/Detail', query: { Id: '10003' } });
    expect(model.items.find((item) => item.key === 'binds')).toMatchObject({ path: '/Admin/UserConnect', query: { userId: '10003' } });
    expect(model.items.find((item) => item.key === 'tokens')).toMatchObject({ path: '/Admin/UserToken', query: { userId: '10003' } });
    expect(model.items.find((item) => item.key === 'oauth')).toMatchObject({ path: '/Admin/OAuthLog', query: { userId: '10003' } });
    expect(model.items.find((item) => item.key === 'logs')).toMatchObject({ path: '/Admin/Log', query: { userId: '10003' } });
    expect(model.items.find((item) => item.key === 'notices')).toMatchObject({
      path: '/Admin/NotificationRecord',
      query: { userId: '10003', channel: 'InApp' },
    });
  });

  it('按路径激活各项，Edit 激活资料', () => {
    const cases: Array<[string, string]> = [
      ['/Admin/User/Edit?Id=5', 'basic'],
      ['/Admin/UserConnect?userId=5', 'binds'],
      ['/Admin/UserToken?userId=5', 'tokens'],
      ['/Admin/OAuthLog?userId=5', 'oauth'],
      ['/Admin/Log?userId=5', 'logs'],
      ['/Admin/NotificationRecord?userId=5&channel=InApp', 'notices'],
    ];
    for (const [url, key] of cases) {
      const [path, search = ''] = url.split('?');
      const query: Record<string, string> = {};
      for (const part of search.split('&').filter(Boolean)) {
        const [k, v] = part.split('=');
        query[k] = v ?? '';
      }
      const model = buildUserNavModel({ path, query, ...admin })!;
      expect(model, url).not.toBeNull();
      expect(model.items.filter((item) => item.active).map((item) => item.key), url).toEqual([key]);
    }
  });

  it('支持 /Detail/:id 路由参数与数组查询首项', () => {
    const model = buildUserNavModel({
      path: '/Admin/User/Detail/88',
      params: { id: '88' },
      query: { userId: ['99', '100'] },
      ...admin,
    })!;
    expect(model.targetId).toBe(88);
    expect(model.items.find((item) => item.key === 'basic')?.query).toEqual({ Id: '88' });
  });

  it('非管理员与缺少 isSystemAdmin 一律不显示他人上下文', () => {
    expect(buildUserNavModel({ path: '/Admin/UserConnect', query: { userId: '10003' }, currentUserId: 5, isSystemAdmin: false })).toBeNull();
    expect(buildUserNavModel({ path: '/Admin/UserConnect', query: { userId: '10003' }, currentUserId: 5 })).toBeNull();
    expect(buildUserNavModel({ path: '/Admin/User/Detail', query: { Id: '10003' }, currentUserId: 5, isSystemAdmin: 'true' as unknown as boolean })).toBeNull();
  });

  it('非管理员可以看自己的用户上下文；管理员也必须有正整数目标', () => {
    const self = buildUserNavModel({ path: '/Admin/User/Detail', query: { Id: '5' }, currentUserId: 5, isSystemAdmin: false });
    expect(self?.kind).toBe('user');
    expect(self?.targetId).toBe(5);

    expect(buildUserNavModel({ path: '/Admin/UserConnect', ...admin })).toBeNull();
    expect(buildUserNavModel({ path: '/Admin/UserConnect', query: { userId: '0' }, ...admin })).toBeNull();
    expect(buildUserNavModel({ path: '/Admin/User/Detail', query: { Id: '-1' }, ...admin })).toBeNull();
  });

  it('无关页面不显示', () => {
    expect(buildUserNavModel({ path: '/Admin/User', query: { userId: '10003' }, ...admin })).toBeNull();
    expect(buildUserNavModel({ path: '/home', ...admin })).toBeNull();
    expect(buildUserNavModel({ path: '/notify', ...admin })).toBeNull();
  });
});

describe('用户上下文列表的初始筛选', () => {
  it('仅系统管理员或本人允许应用 URL 的 userId 过滤', () => {
    expect(isUserContextAllowed({ query: { userId: '20' }, currentUserId: 1, isSystemAdmin: true })).toBe(true);
    expect(isUserContextAllowed({ query: { userId: '20' }, currentUserId: 20, isSystemAdmin: false })).toBe(true);
    expect(isUserContextAllowed({ query: { userId: '20' }, currentUserId: 1, isSystemAdmin: false })).toBe(false);
    expect(isUserContextAllowed({ query: { userId: '20' }, currentUserId: 1 })).toBe(false);
    expect(isUserContextAllowed({ query: {}, currentUserId: 1, isSystemAdmin: true })).toBe(false);
    expect(isUserContextAllowed({ query: { userId: 'abc' }, currentUserId: 1, isSystemAdmin: true })).toBe(false);
  });

  it('关联列表把 userId 映射为 UserId，通知记录附带 Channel', () => {
    expect(buildUserContextSearch('/Admin/UserConnect', { userId: '20' })).toEqual({ UserId: 20 });
    expect(buildUserContextSearch('/Admin/Log', { userId: '20' })).toEqual({ UserId: 20 });
    expect(buildUserContextSearch('/Admin/NotificationRecord', { userId: '20', channel: 'InApp' })).toEqual({
      UserId: 20,
      Channel: 'InApp',
    });
  });

  it('非关联路径、无效编号、空 channel 不产生筛选', () => {
    expect(buildUserContextSearch('/Admin/User/Detail', { userId: '20' })).toEqual({});
    expect(buildUserContextSearch('/Admin/User', { userId: '20' })).toEqual({});
    expect(buildUserContextSearch('/Admin/UserConnect', { id: '20' })).toEqual({});
    expect(buildUserContextSearch('/Admin/UserConnect', { userId: 'abc' })).toEqual({});
    expect(buildUserContextSearch('/Admin/NotificationRecord', { userId: '20', channel: '  ' })).toEqual({ UserId: 20 });
  });

  it('仅写入元数据中存在的字段，忽略大小写', () => {
    const form: Record<string, unknown> = {};
    const applied = applyUserContextSearch(
      '/Admin/NotificationRecord',
      { userId: '20', channel: 'InApp' },
      [{ name: 'userId' }, { name: 'Channel' }],
      form,
    );
    expect(applied).toEqual(['userId', 'Channel']);
    expect(form).toEqual({ userId: 20, Channel: 'InApp' });

    const missing: Record<string, unknown> = {};
    expect(applyUserContextSearch('/Admin/Log', { userId: '20' }, [], missing)).toEqual([]);
    expect(missing).toEqual({});
  });
});
