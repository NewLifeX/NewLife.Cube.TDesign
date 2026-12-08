import { describe, expect, it } from 'vitest';
import {
  cronSegments,
  describeCron,
  isCompleteCron,
  normalizeCronWeekdays,
  validateCron,
  CRON_PRESETS,
} from '@/utils/cron';
import { setLocale } from '@/utils/i18n';

describe('Cron 表达式', () => {
  it('星期英文缩写归一为数字', () => {
    expect(normalizeCronWeekdays('0 0 9 ? * MON')).toBe('0 0 9 ? * 1');
    expect(normalizeCronWeekdays('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCronWeekdays('0 0 9 ? * MON,WED,FRI')).toBe('0 0 9 ? * 1,3,5');
    // 月份缩写同样归一
    expect(normalizeCronWeekdays('0 0 9 1 JAN *')).toBe('0 0 9 1 1 *');
  });

  it('六段拆分与补全', () => {
    expect(cronSegments('0 0 9 * * *')).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(cronSegments('0 0 9')).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(isCompleteCron('0 0 9 * * *')).toBe(true);
    expect(isCompleteCron('0 0 9')).toBe(false);
  });

  it('段数不足与越界给出不同结论', () => {
    expect(validateCron('0 0 9')).toBe('incomplete');
    expect(validateCron('')).toBe('incomplete');
    expect(validateCron('0 0 25 * * *')).toBe('invalid');
    expect(validateCron('0 0 9 * * *')).toBeNull();
  });

  it('完整表达式生成人话预览，段数不足时为空', () => {
    setLocale('zh-CN');
    const summary = describeCron(normalizeCronWeekdays('0 0 9 ? * MON'));
    expect(summary).toContain('周一');
    expect(summary).toContain('第 9 时');
    expect(describeCron('0 0 9')).toBe('');
  });

  it('常用模板均为合法六段表达式', () => {
    expect(CRON_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of CRON_PRESETS) {
      expect(validateCron(preset.value)).toBeNull();
    }
  });
});
