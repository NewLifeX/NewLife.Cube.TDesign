/**
 * 登录/注册结果分流。
 *
 * 共享包 `@newlifex/cube` 对业务码非 0 的响应会 `Promise.reject(new ApiError(...))`，
 * 因此 `-7`（需要 MFA）与 `-6`（需要图形验证码）不会走成功回调，必须在 catch 中按 code/message 重新分流。
 * 本模块把这些判定收敛为纯函数，登录页、注册页与单测共用同一口径。
 */
import { ApiError } from '@newlifex/cube';
import { extractRefreshToken } from '@/utils/tokenRefresh';

/** 登录结果类型 */
export type AuthOutcomeKind = 'success' | 'mfa' | 'captcha' | 'pending' | 'rateLimited' | 'error';

/** 分流后的登录结果 */
export interface AuthOutcome {
  /** 结果类型 */
  kind: AuthOutcomeKind;
  /** 提示文案 */
  message: string;
  /** 访问令牌（success） */
  accessToken?: string;
  /** 刷新令牌（success；用于自动续期） */
  refreshToken?: string;
  /** 令牌有效期（秒） */
  expireIn?: number;
  /** MFA 挂起令牌（mfa） */
  mfaToken?: string;
  /** 图形验证码编号（captcha） */
  captchaId?: string;
  /** 图形验证码图片（SVG 或 data URL） */
  captchaImage?: string;
  /** 是否待激活（pending） */
  pendingActivation?: boolean;
  /** 已发送激活的渠道，mail/sms */
  channels?: string[];
  /** 限流重试秒数（rateLimited） */
  retryAfter?: number;
}

/** 旧客户端兼容：message 中的 mfa_required:{token} */
const MFA_MESSAGE = /mfa_required:\s*(\S+)/i;

/** 动态验证码提示（服务端 message 的多种写法） */
const CAPTCHA_MESSAGE = /(captcha|验证码)/i;

/** 限流提示 */
const RATE_LIMIT_MESSAGE = /(too\s*many|rate\s*limit|频繁|限流|稍后再试|too many requests)/i;

/** 数值安全转换 */
function toNumber(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * 从 message 或响应数据中提取 MFA 挂起令牌。
 *
 * @param message 服务端消息，兼容 `mfa_required:{token}`
 * @param data 响应数据，优先取 `mfaToken`
 * @returns 挂起令牌；不存在返回空串
 */
export function extractMfaToken(message?: string | null, data?: Record<string, unknown> | null): string {
  const direct = data?.mfaToken ?? data?.MfaToken;
  if (direct) return String(direct);
  return MFA_MESSAGE.exec(message ?? '')?.[1] ?? '';
}

/**
 * 读取验证码图片。兼容 SVG 原文、data URL 与站内相对路径。
 *
 * @param data 响应数据（captchaImage/captchaUrl/image）
 * @returns 图片地址或 SVG 原文；不存在返回空串
 */
export function extractCaptchaImage(data?: Record<string, unknown> | null): string {
  const value = data?.captchaImage ?? data?.CaptchaImage ?? data?.captchaUrl ?? data?.CaptchaUrl ?? data?.image ?? data?.Image;
  return value ? String(value) : '';
}

/**
 * 按业务码与响应数据分流登录结果。
 *
 * @param code 业务码（0 成功，-6 验证码，-7 MFA）
 * @param message 服务端消息
 * @param data 响应数据
 * @returns 分流结果
 * @example classifyAuthPayload(-7, 'mfa_required:abc', null).kind // 'mfa'
 */
export function classifyAuthPayload(code: unknown, message?: string | null, data?: unknown): AuthOutcome {
  const payload = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const text = String(message ?? '');
  const numeric = toNumber(code);

  if (numeric === 0 || numeric === 200) {
    const accessToken = String(payload.accessToken ?? payload.token ?? payload.Token ?? '');
    if (extractMfaToken(text, payload)) {
      return { kind: 'mfa', message: text || '请输入二步验证码', mfaToken: extractMfaToken(text, payload) };
    }
    if (payload.pendingActivation === true) {
      return {
        kind: 'pending',
        message: text || '账号尚未激活，请先完成激活后再登录',
        pendingActivation: true,
        channels: Array.isArray(payload.channels) ? payload.channels.map(String) : [],
      };
    }
    if (accessToken) {
      return {
        kind: 'success',
        message: text || '登录成功',
        accessToken,
        refreshToken: extractRefreshToken(payload) || undefined,
        expireIn: toNumber(payload.expireIn ?? payload.expire_in ?? payload.ExpireIn),
      };
    }
    return { kind: 'error', message: text || '登录失败' };
  }

  if (numeric === -7) {
    return {
      kind: 'mfa',
      message: text || '账号已开启二步验证，请输入验证码',
      mfaToken: extractMfaToken(text, payload),
    };
  }

  if (numeric === -6) {
    return {
      kind: 'captcha',
      message: text || '请输入图形验证码',
      captchaId: payload.captchaId ? String(payload.captchaId) : undefined,
      captchaImage: extractCaptchaImage(payload),
    };
  }

  if (numeric === 429) {
    return { kind: 'rateLimited', message: text || '操作过于频繁，请稍后再试', retryAfter: toNumber(payload.retryAfter) ?? 60 };
  }

  if (MFA_MESSAGE.test(text)) {
    return { kind: 'mfa', message: text, mfaToken: extractMfaToken(text, payload) };
  }
  if (numeric === -2 && CAPTCHA_MESSAGE.test(text)) {
    return {
      kind: 'captcha',
      message: text,
      captchaId: payload.captchaId ? String(payload.captchaId) : undefined,
      captchaImage: extractCaptchaImage(payload),
    };
  }

  return { kind: 'error', message: text || '登录失败' };
}

/** 读取 HTTP 状态码（兼容 axios 错误与 ApiError） */
function statusOf(error: unknown): number | undefined {
  const anyError = error as { status?: unknown; response?: { status?: unknown; data?: unknown; headers?: Record<string, unknown> } } | null;
  const fromResponse = toNumber(anyError?.response?.status);
  return fromResponse ?? toNumber(anyError?.status);
}

/** 读取 Retry-After 秒数 */
function retryAfterOf(error: unknown): number | undefined {
  const headers = (error as { response?: { headers?: Record<string, unknown> } } | null)?.response?.headers;
  if (!headers) return undefined;
  const value = headers['retry-after'] ?? headers['Retry-After'];
  const seconds = toNumber(value);
  if (seconds != null) return seconds;
  if (typeof value === 'string') {
    const date = Date.parse(value);
    if (!Number.isNaN(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1000));
  }
  return undefined;
}

/**
 * 把异常分流为登录结果。
 *
 * 优先读 `ApiError.code`，其次读 axios 响应体 code，最后按 message 文本兜底；
 * 429/限流单独返回，便于登录页做倒计时。
 *
 * @param error 捕获到的异常
 * @returns 分流结果
 */
export function classifyAuthError(error: unknown): AuthOutcome {
  if (error instanceof ApiError) {
    const payload = (error.response?.data ?? {}) as unknown;
    return classifyAuthPayload(error.code, error.message, payload);
  }

  const anyError = error as
    | {
        code?: unknown;
        message?: unknown;
        response?: { status?: unknown; data?: unknown };
      }
    | null;
  const status = statusOf(error);
  const body = (anyError?.response?.data ?? {}) as Record<string, unknown>;
  const bodyCode = toNumber(body.code);
  const payload = (body.data && typeof body.data === 'object' ? body.data : body) as Record<string, unknown>;
  const message = String(body.message ?? anyError?.message ?? '');

  if (status === 429) {
    return {
      kind: 'rateLimited',
      message: message || '操作过于频繁，请稍后再试',
      retryAfter: toNumber(body.retryAfter) ?? retryAfterOf(error) ?? 60,
    };
  }
  if (bodyCode != null) {
    const outcome = classifyAuthPayload(bodyCode, message, payload);
    if (outcome.kind !== 'error' || message) return outcome;
  }
  if (MFA_MESSAGE.test(message)) return { kind: 'mfa', message, mfaToken: extractMfaToken(message, payload) };
  if (RATE_LIMIT_MESSAGE.test(message)) {
    return { kind: 'rateLimited', message, retryAfter: retryAfterOf(error) ?? 60 };
  }
  if (CAPTCHA_MESSAGE.test(message)) {
    return {
      kind: 'captcha',
      message,
      captchaId: payload.captchaId ? String(payload.captchaId) : undefined,
      captchaImage: extractCaptchaImage(payload),
    };
  }
  return { kind: 'error', message: message || '操作失败' };
}

/**
 * 判断异常是否为未登录（401）。
 *
 * @param error 异常
 * @returns 是否 401
 */
export function isUnauthorizedError(error: unknown): boolean {
  if (error instanceof ApiError) return error.code === 401 || error.code === 4001;
  const status = statusOf(error);
  return status === 401;
}
