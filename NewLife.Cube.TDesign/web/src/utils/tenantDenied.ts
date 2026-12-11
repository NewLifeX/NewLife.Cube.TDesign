/**
 * 403 页的租户上下文判定
 *
 * 多租户下用户看到「没有权限」时，往往分不清是权限不足还是进错了租户，
 * 因此按 `TenantDeniedTip` 开关追加当前租户名。但**切换入口不能受该开关影响**：
 * 一旦提示被关掉，用户就失去了换到有权限租户的唯一出口。
 *
 * 抽成纯函数便于单测，也保证各皮肤行为一致。
 */

/** 判定所需的用户信息子集（各皮肤 store 的 userInfo 都满足该形状） */
export interface TenantDeniedSource {
  /** 当前租户编号。0=管理后台，>0=租户 */
  tenantId?: number;
  /** 当前租户名称 */
  tenantName?: string;
  /** 租户内无权限时是否提示当前租户名。false 时不提示 */
  tenantDeniedTip?: boolean;
  /** 可切换租户列表 */
  tenants?: unknown[];
}

/**
 * 403 页应显示的租户名
 *
 * @param info 当前用户信息
 * @returns 需要提示时返回租户名，否则返回空字符串
 */
export function deniedTenantHint(info: TenantDeniedSource | null | undefined): string {
  if (!info) return '';
  // 只在租户上下文（tenantId>0）且未关闭提示时显示
  if ((info.tenantId ?? 0) <= 0) return '';
  if (info.tenantDeniedTip === false) return '';
  return info.tenantName || '';
}

/**
 * 403 页是否提供「切换租户」入口
 *
 * 只依赖「处于租户上下文 + 有可切换目标」，与提示开关无关。
 *
 * @param info 当前用户信息
 * @returns 需要显示切换入口时返回 true
 */
export function canSwitchFromDenied(info: TenantDeniedSource | null | undefined): boolean {
  if (!info) return false;
  if ((info.tenantId ?? 0) <= 0) return false;
  return (info.tenants?.length ?? 0) > 0;
}

/**
 * 登录配置里的租户字段
 *
 * 后端 /Auth/LoginConfig 早已下发，但共享包 `LoginConfig` 类型尚未纳入
 * （已在本仓库源码补上，等发版后即可删除本接口）。登录页用它断言，避免为
 * 三个字段整包升级。
 */
export interface LoginTenantFields {
  /** 是否在登录页显示当前租户（后端已用 EnableTenant && LoginShowTenant 合成） */
  loginShowTenant?: boolean;
  /** 当前解析到的租户名 */
  tenantName?: string | null;
}
