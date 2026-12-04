import { createApp } from 'vue';
import { createPinia } from 'pinia';
import TDesign from 'tdesign-vue-next';
import 'tdesign-vue-next/es/style/index.css';
import { extractTokenFromHash } from '@newlifex/cube';
import App from './App.vue';
import router from './router';
import { api } from './api';
import { applyDarkMode, loadDarkMode } from './utils/theme';
import { applyHtmlLanguage, loadLanguage } from './utils/language';
import { setupI18n } from './i18n';
import { registerAppPresets } from './utils/presets';

applyDarkMode(loadDarkMode());
applyHtmlLanguage(loadLanguage());
registerAppPresets();

// SSO/OIDC 回跳可能以 #token= 传递访问令牌：先落库再从地址栏移除，避免令牌留在历史记录里
const hashToken = extractTokenFromHash(window.location.hash);
if (hashToken) {
  api.tokenManager.setToken(hashToken);
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

const app = createApp(App);
setupI18n(app);
app.use(createPinia());
app.use(router);
app.use(TDesign);
app.mount('#app');

// 路由就绪后再次清理 SSO 回跳片段：首次清理可能被路由导航带回 /home#token=…
void router.isReady().then(() => {
  if (!window.location.hash.includes('token=')) return;
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
});
