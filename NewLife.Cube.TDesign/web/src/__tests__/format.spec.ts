import { describe, expect, it } from 'vitest';
import {
  formatDateTime,
  formatFieldValue,
  formatJsonText,
  formatNumber,
  formatTimeSpan,
  htmlToText,
  isDateOnlyField,
  jsonPreview,
  rawFieldValue,
  resolveFieldLink,
  splitMultiValue,
} from '@/utils/format';
import type { DataField } from '@newlifex/cube';

const field = (patch: Partial<DataField>): DataField => ({ name: 'Value', typeName: 'String', ...patch });

describe('formatFieldValue', () => {
  it('字典值翻译为显示文本', () => {
    const kind = field({ name: 'Kind', typeName: '测试枚举', dataSource: { '1': '选项一', '2': '选项二' } });
    expect(formatFieldValue(kind, 2)).toBe('选项二');
    expect(formatFieldValue(kind, '9')).toBe('9');
  });

  it('多选字典按顿号连接', () => {
    const multi = field({ name: 'MultiVal', itemType: 'multipleSelect', dataSource: { a: '甲', b: '乙' } });
    expect(formatFieldValue(multi, 'a,b')).toBe('甲、乙');
  });

  it('布尔字段输出中文是/否', () => {
    expect(formatFieldValue(field({ typeName: 'Boolean' }), true)).toBe('是');
    expect(formatFieldValue(field({ typeName: 'Boolean' }), false)).toBe('否');
  });

  it('日期与日期时间分别裁剪', () => {
    expect(formatFieldValue(field({ typeName: 'DateTime', name: 'CreateTime' }), '2026-12-02T14:03:05')).toBe(
      '2026-12-02 14:03:05',
    );
    expect(formatFieldValue(field({ typeName: 'DateTime', name: 'GraduationDate' }), '2026-12-02 14:03:05')).toBe(
      '2026-12-02',
    );
  });

  it('时长按描述单位还原为时分秒', () => {
    const span = field({ name: 'OnlineTime', typeName: 'Int32', itemType: 'TimeSpan', description: '在线时长，单位秒' });
    expect(formatFieldValue(span, 3661)).toBe('01:01:01');
  });

  it('Decimal 按 scale 补齐小数位', () => {
    expect(formatFieldValue(field({ typeName: 'Decimal', scale: 2 }), 12.5)).toBe('12.50');
  });

  it('富文本与 JSON 输出摘要', () => {
    expect(formatFieldValue(field({ itemType: 'html' }), '<p>你好&nbsp;<b>世界</b></p>')).toBe('你好 世界');
    expect(jsonPreview('{"a":1,"b":2}')).toBe('{"a":1,"b":2}');
    expect(formatJsonText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(formatJsonText('{bad')).toBe('{bad');
  });

  it('空值输出空串', () => {
    expect(formatFieldValue(field({}), null)).toBe('');
    expect(formatFieldValue(field({}), '')).toBe('');
  });
});

describe('formatDateTime', () => {
  it('非法值原样返回', () => {
    expect(formatDateTime('not-a-date')).toBe('not-a-date');
  });

  it('未赋值日期不展示', () => {
    expect(formatDateTime('0001-01-01T00:00:00')).toBe('');
    expect(formatFieldValue(field({ typeName: 'DateTime', name: 'LastLogin' }), '0001-01-01 00:00:00')).toBe('');
  });

  it('时间戳格式化', () => {
    const date = new Date(2026, 0, 2, 3, 4, 5);
    expect(formatDateTime(date.getTime())).toBe('2026-01-02 03:04:05');
    expect(formatDateTime(date.getTime(), false)).toBe('2026-01-02');
  });
});

describe('rawFieldValue', () => {
  it('优先 valueField，空值回退本字段', () => {
    const name = field({ name: 'Name', valueField: 'DisplayName' });
    expect(rawFieldValue({ displayName: '小明' }, name)).toBe('小明');
    expect(rawFieldValue({ name: '账号' }, name)).toBe('账号');
  });
});

describe('resolveFieldLink', () => {
  it('替换 URL 占位符并保留目标', () => {
    const link = field({ name: 'TraceId', url: 'http://trace/{TraceId}', target: '_blank', text: '追踪' });
    const result = resolveFieldLink(link, { traceId: 'abc' });
    expect(result).toEqual({ href: 'http://trace/abc', text: '追踪', target: '_blank' });
  });

  it('无 url 返回 null', () => {
    expect(resolveFieldLink(field({}), { value: 1 })).toBeNull();
  });

  it('占位字段为空时不生成链接，空 TraceId 不再拼出坏地址', () => {
    const link = field({ name: 'TraceId', url: 'http://trace/{TraceId}', target: '_blank', text: '追踪' });
    expect(resolveFieldLink(link, { traceId: '' })).toBeNull();
    expect(resolveFieldLink(link, {})).toBeNull();
    expect(resolveFieldLink(link, { TraceId: 'abc' })).not.toBeNull();
    // 没有行占位符的静态链接不受空行值影响
    expect(resolveFieldLink(field({ name: 'Members', url: '/Admin/TenantUser/Manage?tenantId=1' }), {})).not.toBeNull();
  });
});

describe('辅助函数', () => {
  it('isDateOnlyField 识别 ItemType 与名称后缀', () => {
    expect(isDateOnlyField(field({ itemType: 'date' }))).toBe(true);
    expect(isDateOnlyField(field({ name: 'GraduationDate' }))).toBe(true);
    expect(isDateOnlyField(field({ name: 'CreateTime' }))).toBe(false);
    expect(isDateOnlyField(field({ itemType: 'datetime', name: 'Birthday' }))).toBe(false);
  });

  it('splitMultiValue 支持数组与 JSON 串', () => {
    expect(splitMultiValue(['a', 'b'])).toEqual(['a', 'b']);
    expect(splitMultiValue('["a","b"]')).toEqual(['a', 'b']);
    expect(splitMultiValue('a, b ,')).toEqual(['a', 'b']);
  });

  it('htmlToText 还原常见实体', () => {
    expect(htmlToText('<div>a &amp; b</div>')).toBe('a & b');
  });

  it('formatNumber 对非法值原样返回', () => {
    expect(formatNumber(field({ typeName: 'Int32' }), 'abc')).toBe('abc');
    expect(formatTimeSpan(field({ itemType: 'TimeSpan', description: '单位分钟' }), 90)).toBe('01:30:00');
  });
});
