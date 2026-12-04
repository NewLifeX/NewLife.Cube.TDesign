import type { App } from 'vue';
import { translate } from '@/utils/i18n';

/**
 * 注册模板全局 `$t`。
 *
 * @param app Vue 应用实例
 */
export function setupI18n(app: App): void {
  app.config.globalProperties.$t = translate;
}
