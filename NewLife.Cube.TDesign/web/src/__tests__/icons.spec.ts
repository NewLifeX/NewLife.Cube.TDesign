import { describe, expect, it } from 'vitest';
import { iconOptions, resolveIconComponent } from '@/utils/icons';

describe('图标映射', () => {
  it('icon-* 名称解析为组件', () => {
    expect(resolveIconComponent('icon-home')).toBeTruthy();
    expect(resolveIconComponent('ICON-USER')).toBeTruthy();
  });

  it('FontAwesome 名称映射到 TDesign 图标', () => {
    expect(resolveIconComponent('fa-users')).toBe(resolveIconComponent('user-group'));
    expect(resolveIconComponent('fa-table')).toBe(resolveIconComponent('table'));
  });

  it('未知或空名称返回 undefined', () => {
    expect(resolveIconComponent('fa-unknown')).toBeUndefined();
    expect(resolveIconComponent('')).toBeUndefined();
    expect(resolveIconComponent(undefined)).toBeUndefined();
  });

  it('候选图标都可解析', () => {
    const options = iconOptions();
    expect(options.length).toBeGreaterThan(0);
    for (const name of options) expect(resolveIconComponent(name), name).toBeTruthy();
  });
});
