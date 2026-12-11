import { describe, expect, it } from 'vitest';
import { canSwitchFromDenied, deniedTenantHint } from '@/utils/tenantDenied';

describe('403 页租户上下文', () => {
  it('租户内且未关闭提示时显示租户名', () => {
    expect(deniedTenantHint({ tenantId: 2, tenantName: '测试租户', tenantDeniedTip: true })).toBe('测试租户');
  });

  it('TenantDeniedTip 关闭时不显示租户名', () => {
    expect(deniedTenantHint({ tenantId: 2, tenantName: '测试租户', tenantDeniedTip: false })).toBe('');
  });

  it('管理后台（tenantId=0）或未登录时不显示租户名', () => {
    expect(deniedTenantHint({ tenantId: 0, tenantName: '测试租户' })).toBe('');
    expect(deniedTenantHint(null)).toBe('');
    expect(deniedTenantHint(undefined)).toBe('');
  });

  it('切换入口只看是否有可切换目标，与提示开关无关', () => {
    // 关键：关掉 TenantDeniedTip 后仍需能换租户，否则用户没有出口
    expect(canSwitchFromDenied({ tenantId: 2, tenantDeniedTip: false, tenants: [{ id: 1 }] })).toBe(true);
    expect(canSwitchFromDenied({ tenantId: 2, tenants: [{ id: 1 }] })).toBe(true);
  });

  it('没有可切换目标或在管理后台时不给切换入口', () => {
    expect(canSwitchFromDenied({ tenantId: 2, tenants: [] })).toBe(false);
    expect(canSwitchFromDenied({ tenantId: 2 })).toBe(false);
    expect(canSwitchFromDenied({ tenantId: 0, tenants: [{ id: 1 }] })).toBe(false);
    expect(canSwitchFromDenied(null)).toBe(false);
  });
});
