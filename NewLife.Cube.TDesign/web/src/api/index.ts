/**
 * API 客户端：统一接入语言头与租户头。
 *
 * 服务端按 Accept-Language 解析菜单、元数据与运行时消息语言；
 * 实体接口与服务接口共用同一份附加请求头。
 */
import { createCubeApi } from '@newlifex/cube';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';

export const api = createCubeApi({
  baseURL: '',
  // 服务端按 Accept-Language 解析菜单/元数据/消息语言；X-Tenant 传递多租户编码
  additionalRequestHeaders: () => ({ ...languageHeaders(), ...tenantHeaders() }),
});

export default api;
