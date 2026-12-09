import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  mapProviderOf,
  readMeta,
  isRemoteMapSearchField,
  isBareNumericSearchField,
  providerSearchPath,
  mapProviderOption,
  resolveWidthRange,
} from '@/utils/fieldMeta';

const field = (patch: Record<string, unknown>): DataField => ({ name: 'Value', typeName: 'String', ...(patch as Partial<DataField>) });

describe('字段元数据容错读取', () => {
  it('camelCase 与 PascalCase 都能取到', () => {
    expect(readMeta({ mapProvider: { entity: 'User' } }, 'MapProvider')).toEqual({ entity: 'User' });
    expect(readMeta({ MinWidth: 120 }, 'minWidth')).toBe(120);
    expect(readMeta({ columnMaxWidth: 240 }, 'ColumnMaxWidth')).toBe(240);
  });

  it('mapProvider 兼容大小写并归一字段', () => {
    const camel = mapProviderOf(field({ mapField: 'UserId', mapProvider: { entity: 'User', key: 'Id', display: 'Name', table: 'User' } }));
    expect(camel).toEqual({ entity: 'User', key: 'Id', display: 'Name', table: 'User' });

    const pascal = mapProviderOf(field({ MapField: 'TenantId', MapProvider: { Entity: 'Tenant', Key: 'Id', Display: 'Name' } } as any));
    expect(pascal?.entity).toBe('Tenant');
    expect(pascal?.display).toBe('Name');
  });

  it('缺少 entity 的 mapProvider 视为无效', () => {
    expect(mapProviderOf(field({ mapProvider: { key: 'Id' } }))).toBeNull();
    expect(mapProviderOf(null)).toBeNull();
  });
});

describe('搜索项类型判定', () => {
  it('外键有映射无数据源 → 远程模糊搜索', () => {
    const fk = field({ name: 'TenantId', typeName: 'Int32', mapField: 'TenantId', mapProvider: { entity: 'Tenant' } });
    expect(isRemoteMapSearchField(fk)).toBe(true);
    expect(isBareNumericSearchField(fk)).toBe(false);
  });

  it('外键有数据源时用下拉，不做远程检索', () => {
    const fk = field({ name: 'RoleId', typeName: 'Int32', mapField: 'RoleId', mapProvider: { entity: 'Role' }, dataSource: { '1': '管理员' } });
    expect(isRemoteMapSearchField(fk)).toBe(false);
    // 有数据源的数值列不是「裸数值列」，仍需渲染
    expect(isBareNumericSearchField(fk)).toBe(false);
  });

  it('无数据源无映射的纯数值列整项隐藏', () => {
    expect(isBareNumericSearchField(field({ name: 'Count', typeName: 'Int32' }))).toBe(true);
    expect(isBareNumericSearchField(field({ name: 'Name', typeName: 'String' }))).toBe(false);
  });
});

describe('关联表检索', () => {
  it('用户走专用接口，其它实体走带 /api 前缀的 Admin 列表', () => {
    expect(providerSearchPath({ entity: 'User' })).toBe('/Cube/UserSearch');
    expect(providerSearchPath({ entity: 'Tenant' })).toBe('/api/Admin/Tenant');
    expect(providerSearchPath(null)).toBe('');
  });

  it('关联行取显示名作为搜索值（关联键字段做模糊匹配）', () => {
    const provider = { entity: 'Tenant', key: 'Id', display: 'Name' };
    // 值班是显示名而非主键：提交主键会变成精确等值，查不到任何行
    expect(mapProviderOption({ Id: 7, Name: '总部' }, provider)).toEqual({ value: '总部', label: '总部' });
    // 行数据为 camelCase 时同样命中
    expect(mapProviderOption({ id: '9', name: '分部' }, provider)).toEqual({ value: '分部', label: '分部' });
    // 显示名缺失时退回关联键
    expect(mapProviderOption({ Id: 11 }, provider)).toEqual({ value: 11, label: '11' });
    // 既不显示名也无主键时丢弃
    expect(mapProviderOption({}, provider)).toBeNull();
  });
});

describe('列宽区间', () => {
  it('读取 minWidth / columnMaxWidth，并纠正反向区间', () => {
    expect(resolveWidthRange(field({ minWidth: 120, columnMaxWidth: 240 }))).toEqual({ min: 120, max: 240 });
    // 写反的区间自动交换
    expect(resolveWidthRange(field({ minWidth: 200, columnMaxWidth: 160 }))).toEqual({ min: 160, max: 200 });
    // 只给下限时上限按默认 420 封顶
    expect(resolveWidthRange(field({ minWidth: 100 }))).toEqual({ min: 100, max: 420 });
  });

  it('未声明区间返回 null', () => {
    expect(resolveWidthRange(field({ width: 120 }))).toBeNull();
    expect(resolveWidthRange(field({ minWidth: 0, columnMaxWidth: -1 }))).toBeNull();
  });
});
