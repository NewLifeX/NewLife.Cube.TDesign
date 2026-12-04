import { describe, expect, it } from 'vitest';
import { applyHtmlLanguage, isRtlLanguage } from '@/utils/language';
import { applyChrome, loadDensity, loadLayout, loadThemeMode, resolveDark } from '@/utils/uiPrefs';

/** 最小元素桩：只记录 setAttribute */
function fakeElement() {
  const attrs: Record<string, string> = {};
  return {
    attrs,
    setAttribute(name: string, value: string) {
      attrs[name] = value;
    },
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
  } as unknown as HTMLElement & { attrs: Record<string, string> };
}

describe('外观偏好', () => {
  it('主题三态解析为深浅', () => {
    expect(resolveDark('dark')).toBe(true);
    expect(resolveDark('light')).toBe(false);
    // node 环境没有 matchMedia，auto 保守回退浅色
    expect(resolveDark('auto')).toBe(false);
  });

  it('无持久化值时使用默认值', () => {
    expect(loadThemeMode()).toBe('auto');
    expect(loadLayout()).toBe('side');
    expect(loadDensity()).toBe('default');
  });

  it('布局与密度写入 data-* 属性', () => {
    const el = fakeElement();
    applyChrome('mix', 'compact', el);
    expect(el.attrs['data-layout']).toBe('mix');
    expect(el.attrs['data-density']).toBe('compact');
  });
});

describe('语言方向', () => {
  it('识别 RTL 语言', () => {
    expect(isRtlLanguage('ar-SA')).toBe(true);
    expect(isRtlLanguage('fa')).toBe(true);
    expect(isRtlLanguage('zh-CN')).toBe(false);
    expect(isRtlLanguage('en-US')).toBe(false);
    expect(isRtlLanguage(undefined)).toBe(false);
  });

  it('同步 html lang 与 dir', () => {
    const el = fakeElement();
    applyHtmlLanguage('ar-EG', el);
    expect(el.attrs['lang']).toBe('ar-EG');
    expect(el.attrs['dir']).toBe('rtl');

    applyHtmlLanguage('zh-CN', el);
    expect(el.attrs['dir']).toBe('ltr');
  });
});
