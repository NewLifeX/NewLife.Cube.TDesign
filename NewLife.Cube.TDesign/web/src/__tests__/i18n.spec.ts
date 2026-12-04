import { describe, expect, it } from 'vitest';
import { dictionarySize, hasTranslation, setLocale, translate } from '@/utils/i18n';
import { applyHtmlLanguage } from '@/utils/language';

/** 最小元素桩：只实现 applyHtmlLanguage 用到的读写属性 */
function fakeElement(): HTMLElement {
  const attrs = new Map<string, string>();
  return {
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => void attrs.set(name, value),
  } as unknown as HTMLElement;
}

describe('界面词表', () => {
  it('中文原文原样返回', () => {
    setLocale('zh-CN');
    expect(translate('新增')).toBe('新增');
    expect(translate('共 {0} 条', 3)).toBe('共 3 条');
  });

  it('英文命中词表并按占位符替换', () => {
    setLocale('en-US');
    expect(translate('新增')).toBe('New');
    expect(translate('共 {0} 条', 3)).toBe('3 items');
  });

  it('未收录词条回退原文', () => {
    setLocale('en-US');
    expect(translate('这是一个未收录的测试词条')).toBe('这是一个未收录的测试词条');
  });

  it('词表规模与收录判断', () => {
    expect(dictionarySize()).toBeGreaterThan(900);
    expect(hasTranslation('首页')).toBe(true);
  });

  it('切换语言同步 html lang/dir', () => {
    const el = fakeElement();
    applyHtmlLanguage('ar-SA', el);
    expect(el.getAttribute('lang')).toBe('ar-SA');
    expect(el.getAttribute('dir')).toBe('rtl');
    applyHtmlLanguage('en-US', el);
    expect(el.getAttribute('dir')).toBe('ltr');
    setLocale('zh-CN');
  });
});
