<template>
  <div class="login-page" :style="backgroundStyle">
    <div class="login-shell">
      <aside class="login-hero">
        <div class="hero-brand">
          <img v-if="logoSrc" :src="logoSrc" class="hero-logo" alt="" />
          <span v-else class="hero-logo-fallback">{{ $t('魔') }}</span>
          <div class="hero-brand-text">
            <strong>{{ siteConfig?.name || $t('魔方管理平台') }}</strong>
            <span>{{ $t('NewLife Cube · TDesign 皮肤') }}</span>
          </div>
        </div>
        <h1 class="hero-title"><span class="hero-accent">{{ $t('一套账号，') }}</span><br />{{ $t('管理所有业务') }}</h1>
        <p class="hero-desc">{{ $t('统一角色、菜单与权限位三层校验；多租户隔离、全链路审计与 11 语词表随登录生效。') }}</p>
        <ul class="hero-points">
          <li><i class="hero-check">✓</i>{{ $t('角色 + 菜单 + 权限位三层校验，按钮按权限渲染') }}</li>
          <li><i class="hero-check">✓</i>{{ $t('多租户切换：一个账号可进入多个租户与系统管理后台') }}</li>
          <li><i class="hero-check">✓</i>{{ $t('界面文案走 11 语词表，字段与校验由后端按语言下发') }}</li>
          <li><i class="hero-check">✓</i>{{ $t('AI 助手与系统诊断：工作台一键触发，SSE 流式返回报告') }}</li>
        </ul>
        <div class="hero-foot">
          <span v-if="siteConfig?.version">v{{ siteConfig.version }}</span>
          <span>© 2002-{{ new Date().getFullYear() }} {{ $t('新生命团队') }}</span>
          <span class="hero-foot-note">{{ hostHint }}</span>
        </div>
      </aside>

      <section class="login-panel">
        <div class="login-lang">
          <LanguageSwitch />
        </div>
    <t-card class="login-card" :bordered="false">
      <div class="login-header">
        <img v-if="logoSrc" :src="logoSrc" class="login-logo" alt="" />
        <h2>{{ $t('登录') }}</h2>
        <p class="login-sub">{{ $t('使用用户名、手机号或邮箱登录') }}</p>
        <p v-if="siteConfig?.loginTip" class="login-tip">{{ siteConfig.loginTip }}</p>
      </div>

      <t-alert v-if="pendingMessage" theme="warning" class="login-alert" :message="pendingMessage">
        <template #operation>
          <t-link theme="primary" @click="resendActivation">{{ $t('重新发送') }}</t-link>
        </template>
      </t-alert>
      <t-alert v-if="errorMessage" theme="error" class="login-alert" :message="errorMessage">
        <template v-if="rateLimitCountdown > 0" #operation>
          <span class="rate-limit-tip">{{ rateLimitCountdown }} {{ $t('秒后可重试') }}</span>
        </template>
      </t-alert>
      <t-alert v-if="lockMessage" theme="warning" class="login-alert" :message="lockMessage" />
      <t-alert v-if="configError" theme="error" class="login-alert" :message="configError" data-testid="login-config-error" />

      <!-- 登录前明确当前租户，并允许在登录页直接切换（不改变登录态） -->
      <div v-if="showTenantBanner" class="tenant-context" data-testid="login-tenant-context">
        <span class="tenant-context-text">{{ tenantTip }}</span>
        <t-select
          v-if="showTenantSwitch && tenantOptions.length"
          :value="currentTenantId ?? undefined"
          size="small"
          class="tenant-context-switch"
          data-testid="login-tenant-switch"
          @change="handleTenantSwitch"
        >
          <t-option
            v-for="item in tenantOptions"
            :key="item.id"
            :value="item.id"
            :label="item.name || item.code || String(item.id)"
          />
        </t-select>
      </div>

      <t-tabs v-model="activeTab">
        <!-- 密码登录 -->
        <t-tab-panel v-if="passwordEnabled" value="password" :label="$t('密码登录')">
          <t-form :label-width="0" style="margin-top: 16px" @submit="handlePasswordLogin">
            <t-form-item>
              <t-input v-model="form.username" :placeholder="$t('请输入用户名')" size="large" clearable>
                <template #prefix-icon><user-icon /></template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-input v-model="form.password" type="password" :placeholder="$t('请输入密码')" size="large" clearable>
                <template #prefix-icon><lock-on-icon /></template>
              </t-input>
            </t-form-item>
            <t-form-item v-if="showCaptcha" :label="$t('验证码')">
              <div class="captcha-row">
                <t-input v-model="captchaCode" :placeholder="$t('请输入验证码')" class="captcha-input" clearable @enter="handlePasswordLogin" />
                <div class="captcha-image" :title="$t('点击刷新')" @click="loadCaptcha">
                  <img v-if="captchaImageSrc" :src="captchaImageSrc" alt="验证码" />
                  <span v-else v-html="captchaSvg"></span>
                </div>
              </div>
            </t-form-item>
            <t-form-item v-if="enableTenant">
              <t-input v-model="tenantCode" :placeholder="$t('请输入租户编码')" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-checkbox v-model="remember">{{ $t('记住登录状态') }}</t-checkbox>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" type="submit" block size="large" :loading="loading" :disabled="rateLimitCountdown > 0">{{ $t('登录') }}</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>

        <!-- 手机验证码登录 -->
        <t-tab-panel v-if="smsEnabled" value="sms" :label="$t('手机验证码')">
          <t-form :label-width="0" style="margin-top: 16px">
            <t-form-item>
              <t-input v-model="codeForm.username" :placeholder="$t('请输入手机号')" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-input v-model="codeForm.code" :placeholder="$t('请输入验证码')" size="large" clearable>
                <template #suffix>
                  <t-button variant="text" :disabled="smsCountdown > 0" @click="sendLoginCode('Sms')">
                    {{ smsCountdown > 0 ? `${smsCountdown}s 后重发` : '获取验证码' }}
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" block size="large" :loading="codeLoading" :disabled="rateLimitCountdown > 0" @click="handleCodeLogin('mobile')">{{ $t('登录') }}</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>

        <!-- 邮箱验证码登录 -->
        <t-tab-panel v-if="mailEnabled" value="email" :label="$t('邮箱验证码')">
          <t-form :label-width="0" style="margin-top: 16px">
            <t-form-item>
              <t-input v-model="emailForm.username" :placeholder="$t('请输入邮箱地址')" size="large" clearable />
            </t-form-item>
            <t-form-item>
              <t-input v-model="emailForm.code" :placeholder="$t('请输入验证码')" size="large" clearable>
                <template #suffix>
                  <t-button variant="text" :disabled="mailCountdown > 0" @click="sendLoginCode('Mail')">
                    {{ mailCountdown > 0 ? `${mailCountdown}s 后重发` : '获取验证码' }}
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" block size="large" :loading="mailLoading" :disabled="rateLimitCountdown > 0" @click="handleCodeLogin('mail')">{{ $t('登录') }}</t-button>
            </t-form-item>
          </t-form>
        </t-tab-panel>
      </t-tabs>

      <!-- OAuth / 单点登录 -->
      <template v-if="oauthProviders.length">
        <t-divider>{{ $t('第三方登录 / 单点登录') }}</t-divider>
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
        <span>{{ $t('还没有账号？') }}</span>
        <t-link theme="primary" @click="router.push('/register')">{{ $t('立即注册') }}</t-link>
      </div>

      <!-- 忘记密码：重置密码依赖短信/邮件通道，两个通道都关时无意义 -->
      <div v-if="forgotEnabled" class="forgot-link">
        <t-link theme="primary" @click="router.push('/forgot-password')">{{ $t('忘记密码？') }}</t-link>
      </div>

      <div v-if="siteConfig?.copyright || siteConfig?.registration" class="login-footer">
        <div v-if="siteConfig?.copyright" v-html="siteConfig.copyright"></div>
        <div v-if="siteConfig?.registration">
          <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer">{{ siteConfig.registration }}</a>
        </div>
      </div>
    </t-card>
      </section>
    </div>

    <!-- MFA 二步验证 -->
    <t-dialog
      v-model:visible="mfaVisible"
      :header="$t('二步验证')"
      :close-on-overlay-click="false"
      :footer="false"
      width="440px"
    >
      <t-alert v-if="mfaError" theme="error" :message="mfaError" class="login-alert" />
      <p class="mfa-tip">{{ $t('账号已开启二步验证，请输入 Authenticator App 中的 6 位验证码，或使用备用码。') }}</p>
      <t-form :label-width="0" style="margin-top: 12px">
        <t-form-item>
          <t-input v-model="mfaCode" :placeholder="$t('请输入 6 位验证码或备用码')" clearable autofocus @enter="submitMfa" />
        </t-form-item>
        <t-form-item>
          <t-space>
            <t-button theme="primary" :loading="mfaLoading" @click="submitMfa">{{ $t('验证并登录') }}</t-button>
            <t-button variant="outline" @click="cancelMfa">{{ $t('取消') }}</t-button>
          </t-space>
        </t-form-item>
      </t-form>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { applySiteLanguage, translate as $t } from '@/utils/i18n';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { LockOnIcon, UserIcon } from 'tdesign-icons-vue-next';
import type { LoginConfig, OAuthProvider, SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import LanguageSwitch from '@/components/LanguageSwitch.vue';
import { classifyAuthError, classifyAuthPayload, type AuthOutcome } from '@/utils/authResult';
import { acceptLoginSession, extractRefreshToken, getRememberLogin } from '@/utils/tokenRefresh';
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
const configError = ref('');
const pendingMessage = ref('');
const pendingAccount = ref('');
const pendingChannel = ref('Mail');
const lockMessage = ref('');
const remember = ref(getRememberLogin());
const tenantCode = ref('');
const selectedTenantId = ref<number | null>(null);
const rateLimitCountdown = ref(0);
let rateLimitTimer: ReturnType<typeof setInterval> | null = null;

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
/** 宿主地址提示：设计稿标注当前演示端口，便于区分多套皮肤 */
const hostHint = computed(() =>
  typeof window === 'undefined' ? '' : $t('演示宿主：{0}', window.location.host),
);
const backgroundStyle = computed(() =>
  siteConfig.value?.loginBackground ? { backgroundImage: `url(${siteConfig.value.loginBackground})`, backgroundSize: 'cover' } : {},
);
const passwordEnabled = computed(() => loginConfig.value?.login?.password !== false);
const smsEnabled = computed(() => loginConfig.value?.login?.sms === true);
const mailEnabled = computed(() => loginConfig.value?.login?.mail === true);
const registerEnabled = computed(() => loginConfig.value?.register?.enabled === true);
const forgotEnabled = computed(() => smsEnabled.value || mailEnabled.value);
const enableTenant = computed(() => loginConfig.value?.enableTenant === true);
/** 登录链接可用 ?tenant={编号|编码|名称} 指定租户；未指定时由服务端按当前上下文解析 */
const tenantQuery = computed<string | undefined>(() => {
  const value = route.query.tenant;
  const text = Array.isArray(value) ? value[0] : value;
  return text ? String(text) : undefined;
});
/** 可切换租户列表 */
const tenantOptions = computed(() => loginConfig.value?.tenants ?? []);
/** 当前租户编号：切换下拉后以本地选择为准，否则按服务端回传编码反查 */
const currentTenantId = computed<number | null>(() => {
  if (selectedTenantId.value != null) return selectedTenantId.value;
  const code = loginConfig.value?.code;
  if (!code) return null;
  return tenantOptions.value.find((item) => item.code === code)?.id ?? null;
});
/** 当前租户名称：服务端未回传时按列表回退，避免提示为空 */
const currentTenantName = computed(() => {
  const cfg = loginConfig.value;
  if (cfg?.tenantName) return cfg.tenantName;
  const hit = tenantOptions.value.find((item) => item.id === currentTenantId.value);
  return hit?.name || hit?.code || '';
});
/** 是否显示当前租户提示：服务端开关与解析到的租户名同时满足 */
const showTenantBanner = computed(() => loginConfig.value?.loginShowTenant === true && !!currentTenantName.value);
const showTenantSwitch = computed(() => loginConfig.value?.loginTenantSwitch === true);
// 已开启「登录页显示租户」且解析到租户时提示，避免用户进到默认租户而毫不知情
const tenantTip = computed(() => {
  if (!showTenantBanner.value) return '';
  return $t('正在登录：{0}', currentTenantName.value);
});

/** 应用站点/租户品牌与默认语言：品牌、Logo、版权、默认语言随登录配置切换 */
function applySiteData(site?: SiteConfig | null) {
  siteConfig.value = site ?? null;
  if (!site) return;
  appStore.siteConfig = site;
  if (site.language?.current) applySiteLanguage(site.language.current);
  if (typeof document !== 'undefined' && site.name) document.title = site.name;
}

/** 应用登录配置：能力开关、OAuth 列表与租户字段 */
function applyLoginConfig(config: LoginConfig, fallbackTenant?: string) {
  loginConfig.value = config;
  oauthProviders.value = config.oauth ?? [];
  tenantCode.value = config.code ?? fallbackTenant ?? '';
  if (config.login?.password === false) {
    if (config.login.sms) activeTab.value = 'sms';
    else if (config.login.mail) activeTab.value = 'email';
  }
  if (config.login?.captcha) {
    showCaptcha.value = true;
    void loadCaptcha();
  } else {
    showCaptcha.value = false;
  }
}

/** 登录页切换租户：重新拉取该租户的登录配置与站点品牌，未登录因此不刷新页面 */
async function handleTenantSwitch(value: unknown) {
  const raw = Array.isArray(value) ? value[0] : value;
  const tenantId = Number(raw);
  if (!Number.isFinite(tenantId)) return;
  const target = tenantOptions.value.find((item) => item.id === tenantId);
  const key = target?.code || String(tenantId);
  configError.value = '';
  try {
    const [configRes, siteRes] = await Promise.all([
      api.user.getLoginConfig(key),
      api.site.getSite(key).catch(() => null),
    ]);
    if (!configRes.data) {
      configError.value = configRes.message || $t('切换租户失败');
      return;
    }
    selectedTenantId.value = tenantId;
    applyLoginConfig(configRes.data, key);
    if (siteRes?.data) applySiteData(siteRes.data);
    errorMessage.value = '';
  } catch (ex) {
    configError.value = ex instanceof Error ? ex.message : $t('切换租户失败');
    MessagePlugin.error(configError.value);
  }
}

onMounted(async () => {
  if (api.tokenManager.getToken()) {
    void router.replace(resolveLoginRedirect(route.query.redirect));
    return;
  }
  try {
    const [configRes, siteRes] = await Promise.all([
      api.user.getLoginConfig(tenantQuery.value),
      api.site.getSite(tenantQuery.value).catch(() => null),
    ]);
    if (siteRes?.data) applySiteData(siteRes.data);
    if (configRes.data) applyLoginConfig(configRes.data, tenantQuery.value);
    else configError.value = configRes.message || $t('登录配置加载失败');
  } catch (ex) {
    // 非法租户或配置加载失败要明确提示，不能静默落到其他租户
    configError.value = ex instanceof Error ? ex.message : $t('登录配置加载失败');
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

/** 限流倒计时：429 / 登录过于频繁时禁用提交 */
function startRateLimit(seconds: number) {
  const total = Math.max(1, Math.min(600, Math.round(seconds || 60)));
  rateLimitCountdown.value = total;
  if (rateLimitTimer) clearInterval(rateLimitTimer);
  rateLimitTimer = setInterval(() => {
    rateLimitCountdown.value -= 1;
    if (rateLimitCountdown.value <= 0 && rateLimitTimer) {
      clearInterval(rateLimitTimer);
      rateLimitTimer = null;
      rateLimitCountdown.value = 0;
    }
  }, 1000);
}

/** 应用分流结果：成功写令牌并跳转，其余按类型给出界面反馈 */
async function applyOutcome(
  outcome: AuthOutcome,
  login?: { remember: boolean; userName?: string },
): Promise<boolean> {
  switch (outcome.kind) {
    case 'success':
      if (outcome.accessToken) {
        api.tokenManager.setToken(outcome.accessToken, outcome.expireIn);
        acceptLoginSession(outcome.refreshToken, login?.remember === true, login?.userName);
      }
      await finishLogin();
      return true;
    case 'mfa':
      mfaToken.value = outcome.mfaToken || '';
      mfaCode.value = '';
      mfaError.value = '';
      if (!mfaToken.value) {
        errorMessage.value = '服务端未返回二步验证令牌，请重新登录';
        return false;
      }
      mfaVisible.value = true;
      return false;
    case 'captcha':
      showCaptcha.value = true;
      if (outcome.captchaId) captchaId.value = outcome.captchaId;
      if (outcome.captchaImage) {
        const image = String(outcome.captchaImage);
        captchaImageSrc.value = image.startsWith('data:') || image.startsWith('/') ? image : '';
        captchaSvg.value = captchaImageSrc.value ? '' : image;
      } else {
        void loadCaptcha();
      }
      errorMessage.value = outcome.message || '请输入图形验证码';
      return false;
    case 'pending':
      pendingMessage.value = outcome.message || '账号尚未激活，请先完成激活后再登录';
      pendingAccount.value = form.username || codeForm.username || emailForm.username;
      pendingChannel.value = (outcome.channels ?? [])[0] === 'sms' ? 'Sms' : 'Mail';
      return false;
    case 'rateLimited':
      startRateLimit(outcome.retryAfter ?? 60);
      errorMessage.value = `${outcome.message}（${rateLimitCountdown.value} 秒后可重试）`;
      return false;
    default:
      if (showCaptcha.value) void loadCaptcha();
      lockMessage.value = /lock/i.test(outcome.message) ? '账号已被锁定，请联系管理员或稍后再试' : '';
      errorMessage.value = outcome.message || '登录失败';
      MessagePlugin.error(errorMessage.value);
      return false;
  }
}

/** 兼容成功响应的旧分支（code=0 但 message 带 mfa_required 等） */
async function handleLoginResponse(
  res: { code: number; message?: string; data?: unknown },
  login?: { remember: boolean; userName?: string },
): Promise<boolean> {
  return applyOutcome(classifyAuthPayload(res.code, res.message, res.data), login);
}

async function finishLogin(): Promise<void> {
  await userStore.fetchMenus().catch(() => undefined);
  MessagePlugin.success($t('登录成功'));
  await router.push(resolveLoginRedirect(route.query.redirect));
}

async function handlePasswordLogin() {
  errorMessage.value = '';
  lockMessage.value = '';
  if (!form.username || !form.password) {
    MessagePlugin.warning($t('请输入用户名和密码'));
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    MessagePlugin.warning($t('请输入验证码'));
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
    await handleLoginResponse(res, { remember: remember.value, userName: form.username.trim() });
  } catch (ex) {
    await applyOutcome(classifyAuthError(ex), { remember: remember.value, userName: form.username.trim() });
  } finally {
    loading.value = false;
  }
}

async function handleCodeLogin(category: 'mobile' | 'mail') {
  errorMessage.value = '';
  lockMessage.value = '';
  const data = category === 'mobile' ? codeForm : emailForm;
  const loadingRef = category === 'mobile' ? codeLoading : mailLoading;
  if (!data.username) {
    MessagePlugin.warning(category === 'mobile' ? '请输入手机号' : '请输入邮箱地址');
    return;
  }
  if (!data.code) {
    MessagePlugin.warning($t('请输入验证码'));
    return;
  }
  loadingRef.value = true;
  try {
    if (enableTenant.value) saveTenant(tenantCode.value.trim());
    const res = await api.user.login({ username: data.username, password: data.code, category });
    // 验证码登录与 Vue 皮肤同口径：默认具备记住登录状态的续期资格（后端仍下发 refreshToken 才真正生效）
    await handleLoginResponse(res, { remember: true, userName: data.username.trim() });
  } catch (ex) {
    await applyOutcome(classifyAuthError(ex), { remember: true, userName: data.username.trim() });
  } finally {
    loadingRef.value = false;
  }
}

function cancelMfa() {
  mfaVisible.value = false;
  mfaCode.value = '';
  mfaToken.value = '';
  errorMessage.value = '已取消二步验证';
}

async function submitMfa() {
  if (!mfaCode.value) {
    mfaError.value = '请输入验证码';
    return;
  }
  mfaLoading.value = true;
  mfaError.value = '';
  try {
    const res = await api.user.mfaVerify({ mfaToken: mfaToken.value, code: mfaCode.value.trim() });
    const token = res.data?.accessToken;
    if (token) {
      api.tokenManager.setToken(token, res.data?.expireIn);
      const refreshToken = extractRefreshToken(res.data);
      acceptLoginSession(refreshToken, remember.value, form.username.trim());
      mfaVisible.value = false;
      await finishLogin();
      return;
    }
    mfaError.value = res.message || '验证码错误';
  } catch (ex) {
    const outcome = classifyAuthError(ex);
    mfaError.value = outcome.message || '验证失败';
  } finally {
    mfaLoading.value = false;
  }
}

async function resendActivation() {
  if (!pendingAccount.value) return;
  try {
    await api.user.sendActivateCode(pendingChannel.value, pendingAccount.value);
    MessagePlugin.success($t('激活信息已发送'));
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
  if (loginConfig.value?.login?.sendCode && !captchaCode.value) {
    showCaptcha.value = true;
    if (!captchaId.value) await loadCaptcha();
    MessagePlugin.warning($t('请输入图形验证码后再发送'));
    return;
  }
  try {
    await api.user.sendCode({
      channel,
      username: name,
      action: 'login',
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
    });
    MessagePlugin.success($t('验证码已发送'));
    const countRef = channel === 'Sms' ? smsCountdown : mailCountdown;
    countRef.value = 60;
    const timer = setInterval(() => {
      countRef.value -= 1;
      if (countRef.value <= 0) clearInterval(timer);
    }, 1000);
  } catch (ex) {
    const outcome = classifyAuthError(ex);
    if (outcome.kind === 'captcha') {
      showCaptcha.value = true;
      await loadCaptcha();
    } else if (outcome.kind === 'rateLimited') {
      startRateLimit(outcome.retryAfter ?? 60);
    }
    MessagePlugin.error(outcome.message || '发送失败');
  }
}

function oauthLogin(name: string) {
  const redirect = resolveLoginRedirect(route.query.redirect);
  window.location.href = `/Sso/Login/${name}?source=front-end&redirect_uri=${encodeURIComponent(window.location.origin + redirect)}`;
}

onBeforeUnmount(() => {
  if (rateLimitTimer) clearInterval(rateLimitTimer);
});
</script>

<style scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  padding: 40px 24px;
  background: var(--td-bg-color-page, #f5f6f7);
}

.login-shell {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(420px, 0.95fr);
  width: 100%;
  max-width: 1000px;
  background: var(--td-bg-color-container, #fff);
  border: 1px solid var(--td-component-border, #e7e7e7);
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.05);
}

.login-hero {
  position: relative;
  padding: 40px 44px;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(circle at 92% 8%, rgba(0, 82, 217, 0.08) 0, transparent 30%),
    linear-gradient(155deg, #f8fafc 0%, #f2f6ff 58%, #edf3ff 100%);
}

.hero-brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.hero-logo,
.hero-logo-fallback {
  width: 36px;
  height: 36px;
  border-radius: 8px;
  background: var(--td-brand-color, #0052d9);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  object-fit: contain;
}

.hero-brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.hero-brand-text strong {
  font-size: 15px;
  color: var(--td-text-color-primary, #1f2329);
}

.hero-brand-text span {
  font-size: 11px;
  color: var(--td-text-color-placeholder, #8a8f99);
}

.hero-title {
  margin: 34px 0 14px;
  font-size: 34px;
  line-height: 1.32;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: var(--td-text-color-primary, #1f2329);
}

.hero-accent {
  color: var(--td-brand-color, #0052d9);
}

.hero-desc {
  margin: 0;
  max-width: 30em;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--td-text-color-secondary, #5e626b);
}

.hero-points {
  list-style: none;
  margin: 26px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.hero-points li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--td-text-color-secondary, #5e626b);
}

.hero-check {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-style: normal;
  color: var(--td-brand-color, #0052d9);
  background: rgba(0, 82, 217, 0.1);
}

.hero-foot {
  margin-top: auto;
  padding-top: 36px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: var(--td-text-color-placeholder, #8a8f99);
}

.hero-foot-note {
  margin-inline-start: auto;
}

.login-panel {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 32px;
}

.login-lang {
  position: absolute;
  top: 16px;
  right: 16px;
  color: var(--td-text-color-secondary);
}
.mfa-tip {
  margin: 0 0 4px;
  font-size: 13px;
  color: var(--td-text-color-secondary);
  line-height: 1.5;
}
.rate-limit-tip {
  font-size: 12px;
  color: var(--td-warning-color);
}
.login-card {
  width: 400px;
  max-width: 100%;
  border-radius: 6px;
  box-shadow: none;
}
.login-header {
  text-align: center;
  margin-bottom: 16px;
}
.login-logo {
  width: 44px;
  height: 44px;
  margin-bottom: 8px;
}
.login-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.login-sub {
  margin: 0;
  font-size: 12px;
  color: var(--td-text-color-placeholder, #8a8f99);
}
.login-tip {
  color: var(--td-text-color-placeholder);
  font-size: 13px;
  margin: 4px 0 0;
}
.login-alert {
  margin-bottom: 12px;
}
.tenant-context {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  min-width: 0;
  margin-bottom: 12px;
  padding: 9px 12px;
  border: 1px solid var(--td-brand-color-3, #d9e1ff);
  border-radius: 6px;
  background: var(--td-brand-color-1, #f2f3ff);
  color: var(--td-text-color-primary);
  font-size: 13px;
  line-height: 1.6;
}
.tenant-context-text {
  min-width: 0;
  overflow-wrap: anywhere;
}
.tenant-context-switch {
  flex: 0 0 160px;
  max-width: 100%;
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
  max-width: 160px;
  text-align: center;
  line-height: 1.3;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: normal;
  overflow-wrap: anywhere;
}
.register-link {
  text-align: center;
  margin-top: 12px;
  font-size: 13px;
  color: var(--td-text-color-placeholder);
}
.register-link .t-link {
  margin-left: 4px;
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

:global(html[theme-mode='dark']) .login-hero {
  background:
    radial-gradient(circle at 92% 8%, rgba(64, 128, 255, 0.16) 0, transparent 30%),
    linear-gradient(155deg, #17191f 0%, #1b1e26 58%, #141821 100%);
  border-color: rgba(255, 255, 255, 0.12);
}

:global(html[theme-mode='dark']) .hero-title {
  color: rgba(255, 255, 255, 0.92);
}

:global(html[theme-mode='dark']) .hero-desc,
:global(html[theme-mode='dark']) .hero-points li {
  color: rgba(255, 255, 255, 0.66);
}

:global(html[theme-mode='dark']) .hero-brand-text span,
:global(html[theme-mode='dark']) .hero-foot {
  color: rgba(255, 255, 255, 0.45);
}

@media (max-width: 900px) {
  .login-page {
    padding: 0;
  }

  .login-shell {
    grid-template-columns: minmax(0, 1fr);
    min-height: 100vh;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }

  .login-hero {
    display: none;
  }

  .login-panel {
    padding: 20px 16px;
  }

  .login-card {
    width: 440px;
  }
}

@media (max-width: 480px) {
  .login-card {
    width: 100%;
  }
  .tenant-context {
    align-items: stretch;
  }
  .tenant-context-switch {
    flex-basis: 100%;
    width: 100%;
  }
}
</style>
