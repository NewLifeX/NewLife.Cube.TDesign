import { describe, expect, it } from 'vitest';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';
import { buildLoginLocation, isAuthPath, resolveLoginRedirect } from '@/utils/redirect';
import { resolveLovType, optionsFromDataSource } from '@/utils/lov';

describe('密码规则', () => {
  it('按安全策略正则校验', () => {
    const security = { passwordComplexity: true, passwordStrength: '^.{8,}$' };
    expect(validatePassword('1234567', security)).toContain('不符合要求');
    expect(validatePassword('12345678', security)).toBeNull();
  });

  it('策略关闭时只校验最小长度', () => {
    expect(validatePassword('', { passwordComplexity: false })).toBe('请输入密码');
    expect(validatePassword('12345', { passwordComplexity: false })).toContain('不少于');
    expect(validatePassword('123456', { passwordComplexity: false })).toBeNull();
  });

  it('非法正则退化为最小长度', () => {
    expect(validatePassword('123456', { passwordComplexity: true, passwordStrength: '(' })).toBeNull();
  });

  it('两次密码一致校验', () => {
    expect(validatePasswordConfirm('a', '')).toBe('请输入确认密码');
    expect(validatePasswordConfirm('a', 'b')).toBe('两次密码输入不一致');
    expect(validatePasswordConfirm('a', 'a')).toBeNull();
  });
});

describe('登录回跳', () => {
  it('只允许站内路径', () => {
    expect(resolveLoginRedirect('/School/Student')).toBe('/School/Student');
    expect(resolveLoginRedirect('https://evil.com')).toBe('/home');
    expect(resolveLoginRedirect('//evil.com')).toBe('/home');
    expect(resolveLoginRedirect('/login?x=1')).toBe('/home');
    expect(resolveLoginRedirect(undefined)).toBe('/home');
  });

  it('认证页不携带回跳', () => {
    expect(isAuthPath('/register')).toBe(true);
    expect(isAuthPath('/login')).toBe(true);
    expect(buildLoginLocation('/login')).toEqual({ path: '/login' });
    expect(buildLoginLocation('/School/Student')).toEqual({ path: '/login', query: { redirect: '/School/Student' } });
  });
});

describe('LOV 编码', () => {
  it('识别枚举与列表前缀', () => {
    expect(resolveLovType('Enum.UserCenter.Kind')).toBe('ENUM');
    expect(resolveLovType('List.UserCenter.Role')).toBe('LIST');
    expect(resolveLovType('Other.X')).toBeNull();
    expect(resolveLovType()).toBeNull();
  });

  it('dataSource 转选项', () => {
    expect(optionsFromDataSource({ '1': '甲' })).toEqual([{ value: '1', label: '甲' }]);
    expect(optionsFromDataSource(undefined)).toEqual([]);
  });
});
