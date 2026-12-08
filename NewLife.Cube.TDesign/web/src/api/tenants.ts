/**
 * 我的租户接口（/Auth/Tenants、/Auth/SwitchTenant）。
 *
 * 共享包 @newlifex/cube@0.2.0 的 user.switchTenant 把 tenantId 放进 JSON 体，而后端是简单参数、
 * 按查询字符串绑定，且共享包没有读取成员关系的方法，因此这里直接使用请求层。
 *
 * 专用客户端不注册 onResponseError：403/5xx/网络错误由调用处按真实消息提示一次，
 * 不与全局拦截器重复弹窗；401 仍走全局未授权处理。其他页面继续使用 `api`，行为不变。
 */
import { createApiClient, createRequest } from '@newlifex/cube';
import { api, handleUnauthorized } from '@/api';
import { translate } from '@/utils/i18n';
import { languageHeaders } from '@/utils/language';
import { saveTenant, tenantHeaders } from '@/utils/tenant';
import {
  buildSwitchTenantRequest,
  buildTenantListRequest,
  createSwitchGuard,
  isSwitchSuccess,
  isValidTenantPayload,
  normalizeTenantResult,
  type TenantMembershipResult,
} from '@/utils/myTenants';

// 不附加 X-Tenant：租户由服务端 Cookie 决定；列表请求单独带头，切换请求绝不带旧租户头
const request = createRequest(
  createApiClient({
    baseURL: '',
    tokenManager: api.tokenManager,
    additionalRequestHeaders: () => ({ ...languageHeaders() }),
    onUnauthorized: handleUnauthorized,
  }),
);

const guard = createSwitchGuard();

/** 正在切换的租户编号；空闲为 null。页面与顶栏共用，用于禁用全部切换入口 */
export const tenantSwitching = guard.current;

/** 读取当前用户的全部租户成员关系（含停用关系与停用租户） */
export async function fetchMyTenants(): Promise<TenantMembershipResult> {
  const res = await request<unknown>({ ...buildTenantListRequest(), headers: tenantHeaders() });
  // 残缺响应（data:{}、缺 enableTenant、开启多租户却缺 items 等）按加载失败处理，不能误显示“未开启多租户”
  if (!isValidTenantPayload(res?.data)) throw new Error(translate('加载租户失败'));
  return normalizeTenantResult(res.data);
}

/**
 * 切换租户。0=管理后台（仅系统管理员）。
 *
 * 全局同一时刻只允许一个切换：进行中再次调用抛 TenantSwitchBusyError，调用方应静默忽略。
 * 只有业务成功（code===0 且 data===true）才清掉本地保存的旧租户编码，避免之后请求的 X-Tenant 头
 * 优先于服务端 Cookie；HTML、204、空体等一律按失败处理。调用方负责在成功后整页刷新。
 */
export function switchTenant(tenantId: number): Promise<void> {
  return guard.run(tenantId, async () => {
    let body: unknown;
    try {
      body = await request<boolean>(buildSwitchTenantRequest(tenantId));
    } catch (error) {
      // 响应体为 JSON null 时共享请求层会抛 TypeError，按切换失败处理
      if (error instanceof TypeError) throw new Error(translate('切换租户失败'));
      throw error;
    }
    if (!isSwitchSuccess(body)) throw new Error(translate('切换租户失败'));
    saveTenant('');
  });
}
