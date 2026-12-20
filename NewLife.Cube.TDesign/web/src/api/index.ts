/**
 * API 客户端：统一接入语言头与租户头。
 *
 * 服务端按 Accept-Language 解析菜单、元数据与运行时消息语言；
 * 实体接口与服务接口共用同一份附加请求头。
 *
 * 401：清理令牌并带 redirect 跳登录（登录页自身不跳，避免循环）。
 * 403/429/5xx：统一 toast；429 提示稍后重试，页面按需自行展示倒计时。
 */
import { MessagePlugin } from 'tdesign-vue-next';
import { createCubeApi, type CubeApi } from '@newlifex/cube';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';
import { applyPageRequestScope } from '@/utils/pageScope';
import { isAuthPath } from '@/utils/redirect';
import { clearTokenRefreshSession, createTokenRefreshPolicy } from '@/utils/tokenRefresh';

let lastErrorAt = 0;
let lastErrorText = '';

/** 同一提示 2 秒内去重，避免多请求并发时重复弹窗 */
function notifyError(message: string) {
  const now = Date.now();
  if (message === lastErrorText && now - lastErrorAt < 2000) return;
  lastErrorAt = now;
  lastErrorText = message;
  MessagePlugin.error(message);
}

/** 401 全局处理：带 redirect 跳登录（登录页自身不跳）。租户专用请求客户端复用同一行为 */
export function handleUnauthorized() {
  if (typeof window === 'undefined') return;
  clearTokenRefreshSession();
  const path = window.location.pathname || '';
  if (isAuthPath(path)) return;
  const redirect = encodeURIComponent(path + window.location.search + window.location.hash);
  window.location.assign(`/login?redirect=${redirect}`);
}

let apiRef: CubeApi | null = null;

export const api: CubeApi = createCubeApi({
  baseURL: '',
  // 动态页面从路由带入的 tenantId 只附加到该实体页请求，服务端仍负责最终校验
  onRequestHook: (config) => applyPageRequestScope(config),
  // 服务端按 Accept-Language 解析菜单/元数据/消息语言；X-Tenant 传递多租户编码
  additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
  onUnauthorized: handleUnauthorized,
  // 记住我 / 验证码登录 / SSO 回跳建立刷新会话后，401 自动续期并重放原请求一次
  tokenRefresh: createTokenRefreshPolicy(() => {
    if (!apiRef) throw new Error('API client not ready');
    return apiRef.tokenManager;
  }),
  onResponseError: (info) => {
    if (info.status === 403) {
      notifyError('没有权限执行该操作');
      return;
    }
    if (info.status === 429) {
      notifyError('操作过于频繁，请稍后重试');
      return;
    }
    if (info.isNetwork) {
      notifyError('网络连接失败，请检查网络后重试');
      return;
    }
    if (info.status && info.status >= 500) {
      notifyError(info.message || '服务暂时不可用，请稍后重试');
    }
  },
});

apiRef = api;

export default api;
