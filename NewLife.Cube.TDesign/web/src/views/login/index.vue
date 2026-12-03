<template>
  <div class="login-wrap" :style="backgroundStyle">
    <t-card class="login-card" :bordered="false">
      <div class="login-header">
        <img v-if="logoSrc" :src="logoSrc" class="login-logo" alt="" />
        <h2>{{ siteConfig?.name || appStore.siteTitle }}</h2>
        <p v-if="siteConfig?.loginTip" class="login-tip">{{ siteConfig.loginTip }}</p>
      </div>

      <t-alert v-if="pendingMessage" theme="warning" class="login-alert" :message="pendingMessage">
        <template #operation>
          <t-link theme="primary" @click="resendActivation">重新发送</t-link>
        </template>
      </t-alert>
      <t-alert v-if="errorMessage" theme="error" class="login-alert" :message="errorMessage" />

      <t-tabs v-model="activeTab">
        <!-- 密码登录 -->
        <t-tab-panel v-if="passwordEnabled" value="password" label="密码登录">
          <t-form :label-width="0" style="margin-top: 16px" @submit="handlePasswordLogin">
            <t-form-item>
              <t-input v-model="form.username" placeholder="请输入用户名" size="large" clearable>
                <template #prefix-icon><user-icon /></template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-input v-model="form.password" type="password" placeholder="请输入密码" size="large" clearable>
                <template #prefix-icon><lock-on-icon /></template>
              </t-input>
            </t-form-item>
            <t-form-item v-if="showCaptcha" label="验证码">
              <div class="captcha-row">
                <t-input v-model="captchaCode" placeholder="请输入验证码" class="captcha-input" clearable @enter="handlePasswordLogin" />
                <div class="captcha-image" title="点击刷新" @click="loadCaptcha">
                  <img v-if="captchaImageSrc" :src="captchaImageSrc" alt="验证码" />
                  <span v-else v-html="captchaSvg"></span>
                </div>
              </div>
            </t-form-item>
            <t-form-item v-if="enableTenant">
              <t-input v-model="tenantCode" placeholder="请输入租户编码" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-checkbox v-model="remember">记住登录状态</t-checkbox>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" type="submit" block size="large" :loading="loading">登录</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>

        <!-- 手机验证码登录 -->
        <t-tab-panel v-if="smsEnabled" value="sms" label="手机验证码">
          <t-form :label-width="0" style="margin-top: 16px">
            <t-form-item>
              <t-input v-model="codeForm.username" placeholder="请输入手机号" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-input v-model="codeForm.code" placeholder="请输入验证码" size="large" clearable>
                <template #suffix>
                  <t-button variant="text" :disabled="smsCountdown > 0" @click="sendLoginCode('Sms')">
                    {{ smsCountdown > 0 ? `${smsCountdown}s 后重发` : '获取验证码' }}
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" block size="large" :loading="codeLoading" @click="handleCodeLogin('mobile')">登录</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>

        <!-- 邮箱验证码登录 -->
        <t-tab-panel v-if="mailEnabled" value="email" label="邮箱验证码">
          <t-form :label-width="0" style="margin-top: 16px">
            <t-form-item>
              <t-input v-model="emailForm.username" placeholder="请输入邮箱地址" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-input v-model="emailForm.code" placeholder="请输入验证码" size="large" clearable>
                <template #suffix>
                  <t-button variant="text" :disabled="mailCountdown > 0" @click="sendLoginCode('Mail')">
                    {{ mailCountdown > 0 ? `${mailCountdown}s 后重发` : '获取验证码' }}
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" block size="large" :loading="mailLoading" @click="handleCodeLogin('mail')">登录</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>
      </t-tabs>

      <!-- OAuth 第三方登录 -->
      <template v-if="oauthProviders.length">
        <t-divider>第三方登录</t-divider>
        <div class="oauth-list">
          <a
            v-for="provider in oauthProviders"
            :key="provider.name"
            class="oauth-item"
            :title="provider.nickName || provider.name"
            @click="oauthLogin(provider.name)"
          >
            <img v-if="provider.logo" :src="provider.logo" class="oauth-logo" :alt="provider.nickName || provider.name" />
            <span v-else class="oauth-fallback">{{ (provider.nickName || provider.name).charAt(0).toUpperCase() }}</span>
            <span class="oauth-name">{{ provider.nickName || provider.name }}</span>
          </a>
        </div>
      </template>

      <div v-if="registerEnabled" class="register-link">
        <span>还没有账号？</span>
        <t-link theme="primary" @click="router.push('/register')">立即注册</t-link>
      </div>

      <!-- 忘记密码：重置密码依赖短信/邮件通道，两个通道都关时无意义 -->
      <div v-if="forgotEnabled" class="forgot-link">
        <t-link theme="primary" @click="router.push('/forgot-password')">忘记密码？</t-link>
      </div>

      <div v-if="siteConfig?.copyright || siteConfig?.registration" class="login-footer">
        <div v-if="siteConfig?.copyright" v-html="siteConfig.copyright"></div>
        <div v-if="siteConfig?.registration">
          <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer">{{ siteConfig.registration }}</a>
        </div>
      </div>
    </t-card>

    <!-- MFA 二步验证 -->
    <t-dialog
      v-model:visible="mfaVisible"
      header="二步验证"
      :close-on-overlay-click="false"
      :footer="false"
      width="440px"
    >
      <t-alert v-if="mfaError" theme="error" :message="mfaError" class="login-alert" />
      <t-form :label-width="0" style="margin-top: 12px">
        <t-form-item>
          <t-input v-model="mfaCode" placeholder="请输入 Authenticator 验证码或备用码" clearable @enter="submitMfa" />
        </t-form-item>
        <t-form-item>
          <t-space>
            <t-button theme="primary" :loading="mfaLoading" @click="submitMfa">验证</t-button>
            <t-button variant="outline" @click="mfaVisible = false">取消</t-button>
          </t-space>
        </t-form-item>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { LockOnIcon, UserIcon } from 'tdesign-icons-vue-next';
import type { LoginConfig, LoginResult, OAuthProvider, SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { saveTenant } from '@/utils/tenant';
import { resolveLoginRedirect } from '@/utils/redirect';

const route = useRoute();
const router = useRouter();
const appStore = useAppStore();
const userStore = useUserStore();

const form = reactive({ username: '', password: '' });
const codeForm = reactive({ username: '', code: '' });
const emailForm = reactive({ username: '', code: '' });
const loading = ref(false);
const codeLoading = ref(false);
const mailLoading = ref(false);
const smsCountdown = ref(0);
const mailCountdown = ref(0);
const activeTab = ref('password');
const oauthProviders = ref<OAuthProvider[]>([]);
const loginConfig = ref<LoginConfig | null>(null);
const siteConfig = ref<SiteConfig | null>(null);
const errorMessage = ref('');
const pendingMessage = ref('');
const pendingAccount = ref('');
const pendingChannel = ref('Mail');
const remember = ref(false);
const tenantCode = ref('');

// 图形验证码
const showCaptcha = ref(false);
const captchaId = ref('');
const captchaSvg = ref('');
const captchaImageSrc = ref('');
const captchaCode = ref('');

// MFA
const mfaVisible = ref(false);
const mfaToken = ref('');
const mfaCode = ref('');
const mfaError = ref('');
const mfaLoading = ref(false);

const logoSrc = computed(() => siteConfig.value?.logo || appStore.siteConfig?.logo || '');
const backgroundStyle = computed(() =>
  siteConfig.value?.loginBackground ? { backgroundImage: `url(${siteConfig.value.loginBackground})`, backgroundSize: 'cover' } : {},
);
const passwordEnabled = computed(() => loginConfig.value?.login?.password !== false);
const smsEnabled = computed(() => loginConfig.value?.login?.sms === true);
const mailEnabled = computed(() => loginConfig.value?.login?.mail === true);
const registerEnabled = computed(() => loginConfig.value?.register?.enabled === true);
const forgotEnabled = computed(() => smsEnabled.value || mailEnabled.value);
const enableTenant = computed(() => loginConfig.value?.enableTenant === true);

onMounted(async () => {
  if (api.tokenManager.getToken()) {
    void router.replace(resolveLoginRedirect(route.query.redirect));
    return;
  }
  try {
    const [configRes, siteRes] = await Promise.all([
      api.user.getLoginConfig(),
      api.site.getSite().catch(() => null),
    ]);
    loginConfig.value = configRes.data;
    siteConfig.value = siteRes?.data ?? null;
    if (siteRes?.data) appStore.siteConfig = siteRes.data;
    oauthProviders.value = configRes.data?.oauth ?? [];
    tenantCode.value = configRes.data?.code ?? '';
    if (configRes.data?.login?.password === false) {
      if (configRes.data.login.sms) activeTab.value = 'sms';
      else if (configRes.data.login.mail) activeTab.value = 'email';
    }
    if (configRes.data?.login?.captcha) {
      showCaptcha.value = true;
      await loadCaptcha();
    }
  } catch {
    /* 配置加载失败不阻塞登录 */
  }
});

async function loadCaptcha() {
  try {
    const res = await api.user.getCaptcha();
    const data = res.data;
    captchaId.value = data?.captchaId ?? '';
    const image = String(data?.image ?? '');
    if (image.startsWith('data:') || image.startsWith('/')) {
      captchaImageSrc.value = image;
      captchaSvg.value = '';
    } else {
      captchaImageSrc.value = '';
      captchaSvg.value = image;
    }
    captchaCode.value = '';
  } catch {
    /* 验证码获取失败时保持隐藏 */
  }
}

function handleLoginResult(res: { code: number; message?: string; data?: LoginResult | null }): boolean {
  const message = res.message ?? '';
  const data = (res.data ?? {}) as LoginResult & {
    mfaToken?: string;
    captchaRequired?: boolean;
    captchaId?: string;
    captchaImage?: string;
    pendingActivation?: boolean;
    channels?: string[];
  };

  // 需要图形验证码
  if (data.captchaRequired || /CaptchaRequired/i.test(message)) {
    showCaptcha.value = true;
    if (data.captchaId) captchaId.value = data.captchaId;
    if (data.captchaImage) {
      const image = String(data.captchaImage);
      captchaImageSrc.value = image.startsWith('data:') || image.startsWith('/') ? image : '';
      captchaSvg.value = captchaImageSrc.value ? '' : image;
    } else {
      void loadCaptcha();
    }
    errorMessage.value = message || '请输入图形验证码';
    return false;
  }

  // MFA 二步验证
  const token = data.mfaToken ?? /mfa_required:(\S+)/.exec(message)?.[1];
  if (token) {
    mfaToken.value = token;
    mfaCode.value = '';
    mfaError.value = '';
    mfaVisible.value = true;
    return false;
  }

  // 待激活
  if (data.pendingActivation) {
    pendingMessage.value = '账号尚未激活，请先完成激活后再登录';
    pendingAccount.value = form.username || codeForm.username || emailForm.username;
    pendingChannel.value = (data.channels ?? [])[0] === 'sms' ? 'Sms' : 'Mail';
    return false;
  }

  if (res.code === 0 && data.accessToken) return true;

  if (showCaptcha.value) void loadCaptcha();
  errorMessage.value = message || '登录失败';
  MessagePlugin.error(errorMessage.value);
  return false;
}

async function finishLogin(): Promise<void> {
  await userStore.fetchMenus().catch(() => undefined);
  MessagePlugin.success('登录成功');
  await router.push(resolveLoginRedirect(route.query.redirect));
}

async function handlePasswordLogin() {
  errorMessage.value = '';
  if (!form.username || !form.password) {
    MessagePlugin.warning('请输入用户名和密码');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    MessagePlugin.warning('请输入验证码');
    return;
  }
  loading.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const res = await api.user.loginWithPassword(form.username, form.password, {
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
      remember: remember.value,
    });
    if (res.data?.accessToken) api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
    if (handleLoginResult(res)) await finishLogin();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '登录失败';
    MessagePlugin.error(errorMessage.value);
  } finally {
    loading.value = false;
  }
}

async function handleCodeLogin(category: 'mobile' | 'mail') {
  errorMessage.value = '';
  const data = category === 'mobile' ? codeForm : emailForm;
  const loadingRef = category === 'mobile' ? codeLoading : mailLoading;
  if (!data.username) {
    MessagePlugin.warning(category === 'mobile' ? '请输入手机号' : '请输入邮箱地址');
    return;
  }
  if (!data.code) {
    MessagePlugin.warning('请输入验证码');
    return;
  }
  loadingRef.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const res = await api.user.login({ username: data.username, password: data.code, category });
    if (res.data?.accessToken) api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
    if (handleLoginResult(res)) await finishLogin();
  } catch (ex) {
    errorMessage.value = ex instanceof Error ? ex.message : '登录失败';
  } finally {
    loadingRef.value = false;
  }
}

async function submitMfa() {
  if (!mfaCode.value) {
    mfaError.value = '请输入验证码';
    return;
  }
  mfaLoading.value = true;
  mfaError.value = '';
  try {
    const res = await api.user.mfaVerify({ mfaToken: mfaToken.value, code: mfaCode.value });
    if (res.data?.accessToken) {
      api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
      mfaVisible.value = false;
      await finishLogin();
      return;
    }
    mfaError.value = res.message || '验证码错误';
  } catch (ex) {
    mfaError.value = ex instanceof Error ? ex.message : '验证失败';
  } finally {
    mfaLoading.value = false;
  }
}

async function resendActivation() {
  if (!pendingAccount.value) return;
  try {
    await api.user.sendActivateCode(pendingChannel.value, pendingAccount.value);
    MessagePlugin.success('激活信息已发送');
    pendingMessage.value = '激活信息已发送，请查收后完成激活';
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

async function sendLoginCode(channel: 'Sms' | 'Mail') {
  const name = channel === 'Sms' ? codeForm.username : emailForm.username;
  if (!name) {
    MessagePlugin.warning(channel === 'Sms' ? '请输入手机号' : '请输入邮箱地址');
    return;
  }
  try {
    await api.user.sendCode({ channel, username: name, action: 'login' });
    MessagePlugin.success('验证码已发送');
    const countRef = channel === 'Sms' ? smsCountdown : mailCountdown;
    countRef.value = 60;
    const timer = setInterval(() => {
      countRef.value -= 1;
      if (countRef.value <= 0) clearInterval(timer);
    }, 1000);
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

function oauthLogin(name: string) {
  const redirect = resolveLoginRedirect(route.query.redirect);
  window.location.href = `/Sso/Login/${name}?r=${encodeURIComponent(window.location.origin + redirect)}`;
}
</script>

<style scoped>
.login-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: linear-gradient(135deg, #0052d9 0%, #0077ff 100%);
}
.login-card {
  width: 460px;
  border-radius: 8px;
}
.login-header {
  text-align: center;
  margin-bottom: 16px;
}
.login-logo {
  width: 52px;
  height: 52px;
  margin-bottom: 8px;
}
.login-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.login-tip {
  color: var(--td-text-color-placeholder);
  font-size: 13px;
  margin: 0;
}
.login-alert {
  margin-bottom: 12px;
}
.captcha-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.captcha-input {
  flex: 1;
}
.captcha-image {
  width: 108px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--td-component-border);
  border-radius: 4px;
  cursor: pointer;
  overflow: hidden;
}
.captcha-image img,
.captcha-image svg {
  width: 100%;
  height: 100%;
}
.oauth-list {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  margin-top: 8px;
}
.oauth-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  color: inherit;
  text-decoration: none;
}
.oauth-logo {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  object-fit: contain;
}
.oauth-fallback {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--td-bg-color-component);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  font-weight: 600;
}
.oauth-name {
  font-size: 12px;
  margin-top: 4px;
  max-width: 96px;
  text-align: center;
  line-height: 1.3;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-all;
}
.register-link {
  text-align: center;
  margin-top: 12px;
  font-size: 13px;
  color: var(--td-text-color-placeholder);
}
.forgot-link {
  text-align: center;
  margin-top: 4px;
}
.login-footer {
  text-align: center;
  margin-top: 16px;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
.login-footer a {
  color: var(--td-text-color-placeholder);
  text-decoration: none;
}
.login-footer a:hover {
  text-decoration: underline;
}
</style>
