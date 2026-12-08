import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { collectQueryDefaults, readQueryValue } from '@/utils/formDefaults';
import { auditColumnKind, isAuditLogPage } from '@/utils/audit';

const field = (name: string): DataField => ({ name, typeName: 'Int32' });

describe('新增表单查询参数预填', () => {
  it('按字段名回填 tenantId（大小写不敏感）', () => {
    const fields = [field('TenantId'), field('UserId')];
    expect(collectQueryDefaults(fields, { tenantId: '9' })).toEqual({ TenantId: '9' });
    expect(collectQueryDefaults(fields, { TenantId: 5 })).toEqual({ TenantId: 5 });
  });

  it('只回填表单里存在的字段，忽略空值与额外参数', () => {
    const fields = [field('TenantId')];
    expect(collectQueryDefaults(fields, { tenantId: '', userId: 3 })).toEqual({});
    expect(collectQueryDefaults(fields, {})).toEqual({});
  });

  it('编辑场景不预填（详情优先）', () => {
    expect(collectQueryDefaults([field('TenantId')], { tenantId: '9' }, true)).toEqual({});
  });

  it('数组查询参数取首项', () => {
    expect(readQueryValue({ tenantId: ['7', '8'] }, 'TenantId')).toBe('7');
    expect(readQueryValue({}, 'TenantId')).toBeUndefined();
  });
});

describe('按用途设计页面 - 审计日志', () => {
  it('按实体名或路径识别日志页', () => {
    expect(isAuditLogPage('XLog', '/Admin/Log')).toBe(true);
    expect(isAuditLogPage('', '/Admin/Log')).toBe(true);
    expect(isAuditLogPage('User', '/Admin/User')).toBe(false);
  });

  it('真实日志列里结论列命中 Success / Result / Kind，详情列命中 Remark', () => {
    const fields: DataField[] = ['Type', 'Kind', 'Action', 'Remark', 'Success', 'CreateTime'].map((name) => ({
      name,
      typeName: name === 'Success' ? 'Boolean' : 'String',
    }));
    const kinds = Object.fromEntries(fields.map((f) => [f.name, auditColumnKind(f)]));
    expect(kinds.Kind).toBe('conclusion');
    expect(kinds.Success).toBe('conclusion');
    expect(kinds.Remark).toBe('detail');
    expect(kinds.Action).toBe('');
    expect(kinds.Type).toBe('');
  });

  it('主仓把 Success 改名为 Result 后仍识别为结论列', () => {
    expect(auditColumnKind({ name: 'Result', typeName: 'Boolean' } as DataField)).toBe('conclusion');
    expect(auditColumnKind({ name: 'status', typeName: 'String' } as DataField)).toBe('conclusion');
  });
});
