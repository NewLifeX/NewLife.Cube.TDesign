import { describe, expect, it } from 'vitest';
import { Switch as TSwitch } from 'tdesign-vue-next';
import type { DataField } from '@newlifex/cube';
import {
  buildSearchParams,
  describeSearchConditions,
  hasSearchConditions,
  isBooleanSearchField,
  isMultiSearchField,
} from '@/utils/search';
import {
  formatCapacity,
  formatFieldValue,
  formatMoney,
  formatPercent,
  isMarkdownField,
  isPasswordField,
  resolveRowClass,
} from '@/utils/format';
import { escapeHtml, markdownToSafeText, sanitizeHtml, validateUpload } from '@/utils/sanitize';
import { getCellRenderer, getToolbarRenderer, isSwitchableBoolField, registerCellRenderer, registerToolbarRenderer } from '@/utils/renderers';

const field = (patch: Partial<DataField>): DataField => ({ name: 'Value', typeName: 'String', ...patch });

describe('搜索参数', () => {
  it('布尔 false 与数字 0 不被当作空条件', () => {
    const fields = [field({ name: 'Enable', typeName: 'Boolean' }), field({ name: 'Count', typeName: 'Int32' })];
    const params = buildSearchParams(fields, { Enable: false, Count: 0 });
    expect(params).toEqual({ Enable: false, Count: 0 });
  });

  it('多选值提交逗号串', () => {
    const fields = [field({ name: 'RoleId', typeName: 'Int32', multiple: true })];
    const params = buildSearchParams(fields, { RoleId: [1, 2, 3] });
    expect(params.RoleId).toBe('1,2,3');
  });

  it('区间字段同时产出起止参数并剔除空值', () => {
    const fields = [field({ name: 'CreateTime', typeName: 'DateTime', kind: 'range', end: 'CreateTimeEnd' })];
    expect(buildSearchParams(fields, { CreateTime: '2026-01-01', CreateTimeEnd: '' })).toEqual({ CreateTime: '2026-01-01' });
    expect(buildSearchParams(fields, { CreateTime: '', CreateTimeEnd: '2026-01-31' })).toEqual({ CreateTimeEnd: '2026-01-31' });
  });

  it('条件摘要给出字段显示名', () => {
    const fields = [field({ name: 'Name', displayName: '名称' })];
    expect(describeSearchConditions(fields, { Name: 'abc' })).toEqual(['名称: abc']);
    expect(hasSearchConditions({})).toBe(false);
    expect(hasSearchConditions({ Name: 'abc' })).toBe(true);
  });

  it('租户成员页排除租户参数，分页与排序也不算独立业务条件', () => {
    const fields = [field({ name: 'TenantId', displayName: '租户' }), field({ name: 'Name', displayName: '名称' })];
    const member = { excludeTenant: true };
    expect(hasSearchConditions({ TenantId: 9 }, member)).toBe(false);
    expect(hasSearchConditions({ tenantid: 9 }, member)).toBe(false);
    expect(hasSearchConditions({ TENANTID: 9 }, member)).toBe(false);
    expect(hasSearchConditions({ pageIndex: 2, pageSize: 20, sort: 'Name', desc: false }, member)).toBe(false);
    expect(hasSearchConditions({ TenantId: 9, Name: 'abc' }, member)).toBe(true);
    expect(describeSearchConditions(fields, { TenantId: 9, Name: 'abc' }, member)).toEqual(['名称: abc']);
  });

  it('普通实体页的 TenantId 是有效业务筛选', () => {
    const fields = [field({ name: 'TenantId', displayName: '租户' }), field({ name: 'Name', displayName: '名称' })];
    expect(hasSearchConditions({ TenantId: 9 })).toBe(true);
    expect(hasSearchConditions({ TENANTID: 9 })).toBe(true);
    expect(hasSearchConditions({ pageIndex: 2, pageSize: 20, sort: 'Name', desc: false })).toBe(false);
    expect(describeSearchConditions(fields, { TenantId: 9 })).toEqual(['租户: 9']);
  });

  it('识别布尔与多选字段', () => {
    expect(isBooleanSearchField(field({ typeName: 'Boolean' }))).toBe(true);
    expect(isBooleanSearchField(field({ typeName: 'Boolean', dataSource: { '1': '是' } }))).toBe(false);
    expect(isMultiSearchField(field({ itemType: 'multipleSelect' }))).toBe(true);
  });
});

describe('列表格式化', () => {
  it('百分比、金额与容量', () => {
    expect(formatPercent(field({ itemType: 'percent', scale: 2 }), 12.5)).toBe('12.5%');
    expect(formatPercent(field({ itemType: 'percent01', scale: 1 }), 0.125)).toBe('12.5%');
    expect(formatMoney(field({ itemType: 'money' }), 1234.5)).toBe('¥1,234.50');
    expect(formatCapacity(2048)).toBe('2.00 KB');
  });

  it('密码掩码与 Markdown 摘要', () => {
    expect(formatFieldValue(field({ itemType: 'password' }), 'secret')).toBe('******');
    expect(isPasswordField(field({ itemType: 'password' }))).toBe(true);
    expect(isMarkdownField(field({ itemType: 'markdown' }))).toBe(true);
    expect(formatFieldValue(field({ itemType: 'markdown' }), '# 标题\n**加粗**')).toBe('标题 加粗');
  });

  it('行底色按 row-color 字段值映射', () => {
    const fields = [field({ name: 'Enable', view: 'row-color' })];
    expect(resolveRowClass(fields, { enable: false })).toBe('cube-row-muted');
    expect(resolveRowClass(fields, { enable: 'danger' })).toBe('cube-row-danger');
    expect(resolveRowClass(fields, { enable: true })).toBe('');
    expect(resolveRowClass([field({ name: 'Other' })], { other: 1 })).toBe('');
  });
});

describe('XSS 清理与上传限制', () => {
  it('移除脚本与内联事件', () => {
    const html = '<div onclick="alert(1)">hi<script>alert(2)</script><img src="x" onerror="alert(3)"></div>';
    const safe = sanitizeHtml(html);
    expect(safe).not.toMatch(/script/i);
    expect(safe).not.toMatch(/onerror/i);
    expect(safe).not.toMatch(/onclick/i);
    expect(safe).toContain('hi');
  });

  it('拦截 javascript 协议', () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toContain('href="#"');
  });

  it('转义与 Markdown 纯文本', () => {
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
    expect(markdownToSafeText('## 标题\n[链接](http://a)')).toBe('标题 链接');
  });

  it('上传类型与大小校验', () => {
    const image = new File([new Uint8Array(10)], 'a.png', { type: 'image/png' });
    expect(validateUpload(image, { accept: 'image/*', maxSizeMb: 1 })).toBeNull();
    const big = new File([new Uint8Array(2 * 1024 * 1024)], 'b.png', { type: 'image/png' });
    expect(validateUpload(big, { maxSizeMb: 1 })).toContain('1 MB');
    expect(validateUpload(image, { accept: '.pdf' })).toContain('类型');
  });
});

describe('渲染器注册表', () => {
  it('内置渲染器可按名获取', () => {
    expect(getCellRenderer('money')).toBeTypeOf('function');
    expect(getCellRenderer('bool')).toBeTypeOf('function');
    expect(getCellRenderer('unknown')).toBeUndefined();
  });

  it('支持注册自定义单元格与工具栏渲染器', () => {
    registerCellRenderer('unit-test', () => 'ok');
    expect(getCellRenderer('UNIT-TEST')).toBeTypeOf('function');
    const renderer = () => undefined;
    registerToolbarRenderer('unit-toolbar', renderer);
    expect(getToolbarRenderer('unit-toolbar')).toBe(renderer);
  });

  it('仅 Enable 布尔字段渲染为行内开关，其余布尔列保持原展示', () => {
    const bool = getCellRenderer('bool')!;
    const enableField = field({ name: 'Enable', typeName: 'Boolean', view: 'bool' });
    const otherField = field({ name: 'IsApproved', typeName: 'Boolean', view: 'bool' });

    expect(isSwitchableBoolField(enableField)).toBe(true);
    expect(isSwitchableBoolField(field({ name: 'enable' }))).toBe(true);
    expect(isSwitchableBoolField(otherField)).toBe(false);
    expect(isSwitchableBoolField(field({ name: 'Enable', primaryKey: true }))).toBe(false);

    const changes: boolean[] = [];
    const switched = bool(enableField, { row: { Id: 1, Enable: 0 }, value: 0, boolSwitch: { disabled: false, onChange: (v) => changes.push(v) } }) as any;
    expect(switched.type).toBe(TSwitch);
    expect(switched.props.value).toBe(false);
    switched.props.onChange(true);
    expect(changes).toEqual([true]);

    const plain = bool(otherField, { row: { IsApproved: 1 }, value: 1 }) as any;
    expect(plain.type).toBe('span');
    expect(plain.children).toBe('✓');
  });
});
