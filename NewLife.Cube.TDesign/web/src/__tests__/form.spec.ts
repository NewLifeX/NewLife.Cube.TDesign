import { describe, expect, it } from 'vitest';
import type { DataField } from '@newlifex/cube';
import {
  buildSubmitData,
  formatFieldErrors,
  isBlank,
  isFieldRequired,
  isFieldVisible,
  normalizeFieldValue,
  validateFields,
} from '@/utils/form';

const field = (patch: Partial<DataField>): DataField => ({ name: 'Value', typeName: 'String', ...patch });

describe('normalizeFieldValue', () => {
  it('数值类型与数值枚举转数字', () => {
    expect(normalizeFieldValue(field({ typeName: 'Int32' }), '42')).toBe(42);
    expect(normalizeFieldValue(field({ name: 'Kind', typeName: '测试枚举', dataSource: { '1': '甲' } }), '1')).toBe(1);
  });

  it('多选数组转逗号串', () => {
    const multi = field({ itemType: 'multipleSelect' });
    expect(normalizeFieldValue(multi, ['1', '2'])).toBe('1,2');
    expect(normalizeFieldValue(multi, '1,2')).toBe('1,2');
  });

  it('布尔开关归一', () => {
    expect(normalizeFieldValue(field({ typeName: 'Boolean' }), true)).toBe(true);
    expect(normalizeFieldValue(field({ typeName: 'Boolean' }), 'true')).toBe(true);
    expect(normalizeFieldValue(field({ typeName: 'Boolean' }), 0)).toBe(false);
  });

  it('非数值字符串保持并去空白', () => {
    expect(normalizeFieldValue(field({}), '  abc ')).toBe('abc');
    expect(normalizeFieldValue(field({}), '')).toBe('');
  });
});

describe('buildSubmitData', () => {
  it('只回传表单字段并补齐主键', () => {
    const fields = [
      field({ name: 'Name' }),
      field({ name: 'Age', typeName: 'Int32' }),
    ];
    const data = buildSubmitData(fields, { id: 7, name: '小明', age: '18', extra: 'x' }, 'Id', true);
    expect(data).toEqual({ Name: '小明', Age: 18, Id: 7 });
  });

  it('映射字段提交关联键', () => {
    const fields = [field({ name: 'RoleName', mapField: 'RoleId', typeName: 'String' })];
    const data = buildSubmitData(fields, { roleName: '管理员', roleId: 2 }, 'Id', false);
    expect(data).toEqual({ RoleId: 2 });
  });
});

describe('校验', () => {
  it('必填与条件必填', () => {
    expect(isFieldRequired(field({ required: true }))).toBe(true);
    const conditional = field({ name: 'Code', requiredWhen: (model) => model.enable === true });
    expect(isFieldRequired(conditional, { enable: true })).toBe(true);
    expect(isFieldRequired(conditional, { enable: false })).toBe(false);
  });

  it('visibleWhen 控制可见性', () => {
    const conditional = field({ visibleWhen: (model) => model.show === true });
    expect(isFieldVisible(conditional, { show: true })).toBe(true);
    expect(isFieldVisible(conditional, { show: false })).toBe(false);
  });

  it('必填为空给出字段错误', () => {
    const errors = validateFields([field({ name: 'ShortText', displayName: '短文本', required: true })], { shortText: '  ' });
    expect(errors).toEqual([{ field: 'ShortText', message: '短文本不能为空' }]);
  });

  it('长度、邮箱、手机、URL 与 JSON 校验', () => {
    const fields = [
      field({ name: 'Name', displayName: '名称', length: 3 }),
      field({ name: 'Mail', displayName: '邮箱', itemType: 'mail' }),
      field({ name: 'Mobile', displayName: '手机', itemType: 'mobile' }),
      field({ name: 'Url', displayName: '网址', itemType: 'url' }),
      field({ name: 'JsonVal', displayName: 'Json', itemType: 'json' }),
    ];
    const errors = validateFields(fields, {
      name: 'abcdef',
      mail: 'bad',
      mobile: '123',
      url: 'not-url',
      jsonVal: '{bad',
    });
    expect(errors.map((item) => item.field)).toEqual(['Name', 'Mail', 'Mobile', 'Url', 'JsonVal']);
  });

  it('隐藏字段不参与校验', () => {
    const hidden = field({ name: 'Code', displayName: '编码', required: true, visibleWhen: () => false });
    expect(validateFields([hidden], {})).toEqual([]);
  });

  it('isBlank 覆盖空数组与空白串', () => {
    expect(isBlank([])).toBe(true);
    expect(isBlank('  ')).toBe(true);
    expect(isBlank(0)).toBe(false);
  });

  it('formatFieldErrors 合并提示', () => {
    expect(formatFieldErrors([{ field: 'A', message: 'A不能为空' }, { field: 'B', message: 'B不能为空' }])).toBe(
      'A不能为空；B不能为空',
    );
  });

  it('Cron 字段提交前归一星期缩写，段数不足或越界阻断', () => {
    const cron = field({ name: 'Cron', displayName: 'Cron', itemType: 'cron' });
    // 归一：MON → 1
    expect(normalizeFieldValue(cron, '0 0 9 ? * MON')).toBe('0 0 9 ? * 1');
    // 段数不足
    expect(validateFields([cron], { cron: '0 0 9' })).toEqual([
      { field: 'Cron', message: 'Cron需要 6 段：秒 分 时 日 月 周' },
    ]);
    // 段内取值越界
    expect(validateFields([cron], { cron: '0 0 25 * * *' })).toEqual([
      { field: 'Cron', message: 'Cron存在超出取值范围的段' },
    ]);
    // 合法表达式（含缩写）通过
    expect(validateFields([cron], { cron: '0 0 9 ? * MON' })).toEqual([]);
  });
});
