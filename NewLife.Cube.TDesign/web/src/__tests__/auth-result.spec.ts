import { describe, expect, it } from 'vitest';
import { ApiError } from '@newlifex/cube';
import {
  classifyAuthError,
  classifyAuthPayload,
  extractCaptchaImage,
  extractMfaToken,
  isUnauthorizedError,
} from '@/utils/authResult';

describe('authResult', () => {
  it('成功响应返回访问令牌', () => {
    const outcome = classifyAuthPayload(0, 'ok', { accessToken: 'abc', expireIn: 3600 });
    expect(outcome.kind).toBe('success');
    expect(outcome.accessToken).toBe('abc');
    expect(outcome.expireIn).toBe(3600);
  });

  it('code=-7 返回 MFA 并优先取 data.mfaToken', () => {
    const outcome = classifyAuthPayload(-7, 'mfa_required:from-message', { mfaToken: 'from-data' });
    expect(outcome.kind).toBe('mfa');
    expect(outcome.mfaToken).toBe('from-data');
  });

  it('code=0 但 message 含 mfa_required 仍进入 MFA', () => {
    const outcome = classifyAuthPayload(0, 'mfa_required:legacy-token');
    expect(outcome.kind).toBe('mfa');
    expect(outcome.mfaToken).toBe('legacy-token');
  });

  it('code=-6 返回图形验证码与图片', () => {
    const outcome = classifyAuthPayload(-6, '需要图形验证码', { captchaId: 'c1', captchaImage: '<svg/>' });
    expect(outcome.kind).toBe('captcha');
    expect(outcome.captchaId).toBe('c1');
    expect(outcome.captchaImage).toBe('<svg/>');
  });

  it('待激活响应不被当成登录成功', () => {
    const outcome = classifyAuthPayload(0, '请激活邮箱', { pendingActivation: true, channels: ['mail'] });
    expect(outcome.kind).toBe('pending');
    expect(outcome.channels).toEqual(['mail']);
  });

  it('429 返回限流与重试秒数', () => {
    const outcome = classifyAuthPayload(429, '太频繁了', { retryAfter: 30 });
    expect(outcome.kind).toBe('rateLimited');
    expect(outcome.retryAfter).toBe(30);
  });

  it('共享客户端 reject 的 ApiError(-7) 仍能识别 MFA', () => {
    const error = new ApiError({ code: -7, message: 'mfa_required:abc', data: { mfaToken: 'abc' } });
    const outcome = classifyAuthError(error);
    expect(outcome.kind).toBe('mfa');
    expect(outcome.mfaToken).toBe('abc');
  });

  it('共享客户端 reject 的 ApiError(-6) 仍能识别验证码', () => {
    const error = new ApiError({ code: -6, message: 'Captcha required', data: { captchaId: 'cid' } });
    const outcome = classifyAuthError(error);
    expect(outcome.kind).toBe('captcha');
    expect(outcome.captchaId).toBe('cid');
  });

  it('HTTP 429 响应带 Retry-After 时读取秒数', () => {
    const error = { response: { status: 429, headers: { 'retry-after': '12' }, data: {} }, message: 'Too Many Requests' };
    const outcome = classifyAuthError(error);
    expect(outcome.kind).toBe('rateLimited');
    expect(outcome.retryAfter).toBe(12);
  });

  it('普通异常按文本兜底并保守判为错误', () => {
    const outcome = classifyAuthError(new Error('network down'));
    expect(outcome.kind).toBe('error');
    expect(outcome.message).toContain('network down');
  });

  it('提取 MFA 令牌与验证码图片的兼容字段', () => {
    expect(extractMfaToken(undefined, { MfaToken: 'x' })).toBe('x');
    expect(extractCaptchaImage({ CaptchaUrl: '/cube/captcha/1.svg' })).toBe('/cube/captcha/1.svg');
  });

  it('识别 401 未登录', () => {
    expect(isUnauthorizedError({ response: { status: 401 } })).toBe(true);
    expect(isUnauthorizedError(new ApiError({ code: 401, message: 'unauthorized', data: null }))).toBe(true);
    expect(isUnauthorizedError(new Error('x'))).toBe(false);
  });
});
