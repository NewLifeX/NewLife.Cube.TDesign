import { describe, expect, it } from 'vitest';
import { hasTranslation, setLocale, translate } from '@/utils/i18n';
import {
  buildSwitchTenantRequest,
  buildTenantListRequest,
  canSwitchTenant,
  createSwitchGuard,
  disabledReasons,
  formatJoinTime,
  isValidTenantPayload,
  statusKeyOf,
  isCurrentTenant,
  isNetworkError,
  isSwitchBusyError,
  isSwitchSuccess,
  isUnauthorizedError,
  normalizeMembership,
  normalizeTenantResult,
  resolveCurrentTenant,
  showReturnToAdmin,
  tenantErrorMessage,
  tenantNameOf,
  TenantSwitchBusyError,
} from '@/utils/myTenants';

const raw = (patch: Record<string, unknown> = {}) => ({
  tenantId: 11,
  code: 'acme',
  name: 'Acme',
  enable: true,
  tenantEnable: true,
  roleNames: '管理员',
  joinTime: '2026-01-02T03:04:05',
  isCurrent: false,
  canSwitch: true,
  ...patch,
});

/** 构造 axios 风格的 HTTP 错误 */
const httpError = (status: number, data: unknown, message = `Request failed with status code ${status}`) =>
  Object.assign(new Error(message), { isAxiosError: true, response: { status, data } });

describe('我的租户 - 归一化', () => {
  it('完整字段原样归一，超过 10 条全部保留', () => {
    const items = Array.from({ length: 13 }, (_, index) => raw({ tenantId: index + 1, name: `T${index + 1}` }));
    const result = normalizeTenantResult({ enableTenant: true, currentTenantId: 3, isSystemAdmin: false, items });
    expect(result.items).toHaveLength(13);
    expect(result.currentTenantId).toBe(3);
    expect(result.items[12].name).toBe('T13');
    expect(result.items[0]).toMatchObject({ code: 'acme', enable: true, tenantEnable: true, canSwitch: true, roleNames: '管理员' });
  });

  it('兼容 PascalCase，丢弃无效租户编号，空响应安全降级', () => {
    const pascal = normalizeMembership({ TenantId: 5, Name: 'P', Enable: false, TenantEnable: true, CanSwitch: false });
    expect(pascal).toMatchObject({ tenantId: 5, name: 'P', enable: false, tenantEnable: true, canSwitch: false });
    expect(normalizeMembership({ tenantId: 0 })).toBeNull();
    expect(normalizeMembership({ tenantId: 'x' })).toBeNull();
    expect(normalizeMembership(null)).toBeNull();
    expect(normalizeTenantResult(null)).toEqual({ enableTenant: false, currentTenantId: 0, isSystemAdmin: false, items: [] });
    expect(normalizeTenantResult({ enableTenant: true, items: 'bad' }).items).toEqual([]);
  });

  it('缺失 enable 字段不凭空判为停用，缺失 canSwitch 不允许切换', () => {
    const item = normalizeMembership({ tenantId: 2 })!;
    expect(item.enable).toBe(true);
    expect(item.tenantEnable).toBe(true);
    expect(item.canSwitch).toBe(false);
    expect(disabledReasons(item)).toEqual([]);
  });

  it('残缺的 /Auth/Tenants 数据不可信：data:{}、缺 enableTenant、开启多租户却缺 items 或 items 非数组', () => {
    for (const bad of [
      undefined,
      null,
      'ok',
      [],
      {},
      { items: [] },
      { enableTenant: 'true', currentTenantId: 1, items: [] },
      { enableTenant: 1, currentTenantId: 1, items: [] },
      { enableTenant: true },
      { enableTenant: true, currentTenantId: 1 },
      { enableTenant: true, currentTenantId: 1, items: null },
      { enableTenant: true, currentTenantId: 1, items: {} },
      { enableTenant: true, currentTenantId: 1, items: 'x' },
      { enableTenant: true, items: [] },
      { enableTenant: true, currentTenantId: '1', items: [] },
      { enableTenant: true, currentTenantId: 1, items: [{ tenantId: 0 }] },
      { enableTenant: true, currentTenantId: 1, items: [raw(), null] },
    ]) {
      expect(isValidTenantPayload(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('完整数据可信：明确未开启多租户，或开启且 items 为数组（可为空）', () => {
    expect(isValidTenantPayload({ enableTenant: false })).toBe(true);
    expect(isValidTenantPayload({ enableTenant: false, currentTenantId: 0, items: [] })).toBe(true);
    expect(isValidTenantPayload({ enableTenant: true, currentTenantId: 0, items: [] })).toBe(true);
    expect(isValidTenantPayload({ enableTenant: true, currentTenantId: 11, items: [raw()] })).toBe(true);
    expect(isValidTenantPayload({ EnableTenant: true, CurrentTenantId: 11, Items: [{ TenantId: 11 }] })).toBe(true);
  });

  it('状态区分租户停用与成员关系停用，管理员仍可切换时明确说明', () => {
    expect(statusKeyOf(normalizeMembership(raw())!)).toBe('已启用');
    expect(statusKeyOf(normalizeMembership(raw({ tenantEnable: false, canSwitch: false }))!)).toBe('租户已停用');
    expect(statusKeyOf(normalizeMembership(raw({ enable: false, canSwitch: false }))!)).toBe('成员关系已停用');
    expect(statusKeyOf(normalizeMembership(raw({ enable: false, canSwitch: true }))!)).toBe('成员关系已停用（管理员仍可切换）');
    expect(statusKeyOf(normalizeMembership(raw({ enable: false, tenantEnable: false, canSwitch: false }))!)).toBe('租户与成员关系均已停用');
  });

  it('租户显示名依次回退名称、编码、编号', () => {
    expect(tenantNameOf(normalizeMembership(raw())!)).toBe('Acme');
    expect(tenantNameOf(normalizeMembership(raw({ name: '' }))!)).toBe('acme');
    expect(tenantNameOf(normalizeMembership(raw({ name: '', code: '' }))!)).toBe('#11');
  });
});

describe('我的租户 - 判定', () => {
  it('canSwitch 以后端为准，当前租户不可再切换', () => {
    const switchable = normalizeMembership(raw())!;
    expect(canSwitchTenant(switchable, 1)).toBe(true);
    expect(canSwitchTenant(normalizeMembership(raw({ canSwitch: false }))!, 1)).toBe(false);
    expect(canSwitchTenant(normalizeMembership(raw({ isCurrent: true }))!, 1)).toBe(false);
    expect(canSwitchTenant(switchable, 11)).toBe(false);
    expect(isCurrentTenant(switchable, 11)).toBe(true);
    expect(isCurrentTenant(switchable, 0)).toBe(false);
  });

  it('系统管理员成员关系停用但租户启用时仍可切换，停用原因照实展示', () => {
    const item = normalizeMembership(raw({ enable: false, tenantEnable: true, canSwitch: true }))!;
    expect(canSwitchTenant(item, 1)).toBe(true);
    expect(disabledReasons(item)).toEqual(['成员关系已停用']);
    expect(disabledReasons(normalizeMembership(raw({ tenantEnable: false, canSwitch: false }))!)).toEqual(['租户已停用']);
    expect(disabledReasons(normalizeMembership(raw({ enable: false, tenantEnable: false }))!)).toEqual(['租户已停用', '成员关系已停用']);
  });

  it('系统管理员不在管理后台时才显示返回入口，未开启多租户不显示', () => {
    const base = { enableTenant: true, currentTenantId: 11, isSystemAdmin: true, items: [] };
    expect(showReturnToAdmin(base)).toBe(true);
    expect(showReturnToAdmin({ ...base, currentTenantId: 0 })).toBe(false);
    expect(showReturnToAdmin({ ...base, isSystemAdmin: false })).toBe(false);
    expect(showReturnToAdmin({ ...base, enableTenant: false })).toBe(false);
  });

  it('当前租户：成员关系名称、管理后台、非成员租户回退 /Auth/Info', () => {
    const member = normalizeTenantResult({ enableTenant: true, currentTenantId: 11, items: [raw({ isCurrent: true })] });
    expect(resolveCurrentTenant(member)).toEqual({ isAdminConsole: false, name: 'Acme', code: 'acme' });

    const admin = normalizeTenantResult({ enableTenant: true, currentTenantId: 0, isSystemAdmin: true, items: [raw()] });
    expect(resolveCurrentTenant(admin).isAdminConsole).toBe(true);

    const outsider = normalizeTenantResult({ enableTenant: true, currentTenantId: 99, isSystemAdmin: true, items: [raw()] });
    expect(resolveCurrentTenant(outsider, { tenantId: 99, tenantName: '外部租户', tenantCode: 'ext' })).toEqual({
      isAdminConsole: false,
      name: '外部租户',
      code: 'ext',
    });
    expect(resolveCurrentTenant(outsider, { tenantId: 99, tenantCode: 'ext' }).name).toBe('ext');
    expect(resolveCurrentTenant(outsider, { tenantId: 5, tenantName: '别人' }).name).toBe('#99');
    expect(resolveCurrentTenant(outsider, null).name).toBe('#99');
  });

  it('加入时间：占位日期与空值显示 -，ISO 时间转可读文本', () => {
    expect(formatJoinTime('2026-01-02T03:04:05.123')).toBe('2026-01-02 03:04:05');
    expect(formatJoinTime('0001-01-01T00:00:00')).toBe('-');
    expect(formatJoinTime('')).toBe('-');
    expect(formatJoinTime(undefined)).toBe('-');
  });
});

describe('我的租户 - 请求构造', () => {
  it('切换请求用 POST 查询参数，tenantId=0 原样保留且没有请求体', () => {
    const zero = buildSwitchTenantRequest(0);
    expect(zero).toEqual({ url: '/Auth/SwitchTenant', method: 'post', params: { tenantId: 0 } });
    expect('data' in zero).toBe(false);
    expect(buildSwitchTenantRequest(11).params).toEqual({ tenantId: 11 });
    expect(buildTenantListRequest()).toEqual({ url: '/Auth/Tenants', method: 'get' });
  });

  it('非法租户编号直接拒绝，不下发请求', () => {
    expect(() => buildSwitchTenantRequest(-1)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(1.5)).toThrow(RangeError);
    expect(() => buildSwitchTenantRequest(Number.NaN)).toThrow(RangeError);
  });
});

describe('我的租户 - 错误提取', () => {
  const fallback = '兜底提示';

  it('HTTP 400/403/5xx 优先取响应体真实 message', () => {
    expect(tenantErrorMessage(httpError(400, { code: 400, message: '租户不存在或已停用' }), fallback)).toBe('租户不存在或已停用');
    expect(tenantErrorMessage(httpError(403, { message: '  无权进入  ' }), fallback)).toBe('无权进入');
    expect(tenantErrorMessage(httpError(500, { code: 500, message: '服务端异常' }), fallback)).toBe('服务端异常');
    expect(tenantErrorMessage(httpError(502, '网关错误'), fallback)).toBe('网关错误');
  });

  it('响应体无消息时回退兜底，不展示 axios 状态码占位消息，HTML 响应体不当作消息', () => {
    expect(tenantErrorMessage(httpError(500, {}), fallback)).toBe(fallback);
    expect(tenantErrorMessage(httpError(503, '<html>bad gateway</html>'), fallback)).toBe(fallback);
    expect(tenantErrorMessage(httpError(500, null), fallback)).toBe(fallback);
  });

  it('业务码错误（HTTP 200 + code≠0）取 ApiError 的 response.message', () => {
    const apiError = Object.assign(new Error('x'), { name: 'ApiError', code: 500, response: { code: 500, message: '当前用户不属于该租户', data: null } });
    expect(tenantErrorMessage(apiError, fallback)).toBe('当前用户不属于该租户');
    const noMessage = Object.assign(new Error('API error: 500'), { name: 'ApiError', code: 500, response: { code: 500, data: null } });
    expect(tenantErrorMessage(noMessage, fallback)).toBe(fallback);
  });

  it('网络错误给出统一网络提示，且可识别', () => {
    setLocale('zh-CN');
    const network = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
    expect(isNetworkError(network)).toBe(true);
    expect(isNetworkError(httpError(500, {}))).toBe(false);
    expect(tenantErrorMessage(network, fallback)).toBe('网络连接失败，请检查网络后重试');
    expect(tenantErrorMessage(null, fallback)).toBe(fallback);
    expect(tenantErrorMessage(new Error('本地错误'), fallback)).toBe('本地错误');
  });

  it('401（HTTP 与业务码）识别为未授权，由全局处理接管', () => {
    expect(isUnauthorizedError(httpError(401, { message: '未登录' }))).toBe(true);
    expect(isUnauthorizedError(Object.assign(new Error('x'), { name: 'ApiError', code: 401 }))).toBe(true);
    expect(isUnauthorizedError(Object.assign(new Error('x'), { name: 'ApiError', code: 4001 }))).toBe(true);
    expect(isUnauthorizedError(httpError(403, {}))).toBe(false);
    expect(isUnauthorizedError(null)).toBe(false);
  });
});

describe('我的租户 - 切换结果与切换锁', () => {
  it('只有 code===0 且 data===true 才算切换成功', () => {
    expect(isSwitchSuccess({ code: 0, data: true, message: '切换成功' })).toBe(true);
    for (const bad of [
      undefined,
      null,
      '',
      '<html><body>登录</body></html>',
      0,
      true,
      {},
      { code: 0 },
      { code: 0, data: false },
      { code: 0, data: 'true' },
      { code: 0, data: 1 },
      { code: '0', data: true },
      { code: 500, data: true },
    ]) {
      expect(isSwitchSuccess(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('切换进行中拒绝重复调用且不执行任务，tenantId=0 也受锁保护', async () => {
    const guard = createSwitchGuard();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let runs = 0;
    const first = guard.run(0, async () => {
      runs++;
      await gate;
      return 'ok';
    });
    expect(guard.current.value).toBe(0);

    const second = guard.run(3, async () => {
      runs++;
      return 'second';
    });
    await expect(second).rejects.toBeInstanceOf(TenantSwitchBusyError);
    await second.catch((error) => expect(isSwitchBusyError(error)).toBe(true));
    expect(runs).toBe(1);

    release();
    await expect(first).resolves.toBe('ok');
    // 成功后保持锁定（调用方随后整页刷新）
    expect(guard.current.value).toBe(0);
    await expect(guard.run(5, async () => 'again')).rejects.toBeInstanceOf(TenantSwitchBusyError);
  });

  it('切换失败释放锁，允许再次切换', async () => {
    const guard = createSwitchGuard();
    await expect(
      guard.run(2, async () => {
        throw new Error('后端拒绝');
      }),
    ).rejects.toThrow('后端拒绝');
    expect(guard.current.value).toBeNull();
    await expect(guard.run(2, async () => 'retry')).resolves.toBe('retry');
  });

  it('忙碌错误不会被误判为其他错误', () => {
    expect(isSwitchBusyError(new TenantSwitchBusyError())).toBe(true);
    expect(isSwitchBusyError(new Error('x'))).toBe(false);
    expect(isSwitchBusyError(null)).toBe(false);
  });
});

describe('我的租户 - 词条', () => {
  it('页面与摘要用到的词条都有英文译文', () => {
    const keys = [
      '我的租户',
      '返回个人资料',
      '正在加载租户…',
      '当前系统未开启多租户',
      '当前租户',
      '你还没有加入任何租户',
      '已启用',

      '加入时间',
      '停用原因',
      '租户已停用',
      '成员关系已停用',
      '成员关系已停用（管理员仍可切换）',
      '租户与成员关系均已停用',
      '不可切换',
      '当前位于管理后台',
      '返回管理后台',
      '加载租户失败',
      '切换租户失败',
      '网络连接失败，请检查网络后重试',
      '管理后台',
      '（当前）',
      '租户 {0}',
    ];
    for (const key of keys) expect(hasTranslation(key), key).toBe(true);
    setLocale('en-US');
    expect(translate('租户已停用')).toBe('Tenant disabled');
    expect(translate('返回管理后台')).toBe('Back to admin console');
    expect(translate('租户 {0}', 7)).toBe('Tenant 7');
    expect(translate('（当前）')).toBe(' (current)');
    setLocale('zh-CN');
    expect(translate('（当前）')).toBe('（当前）');
  });
});
