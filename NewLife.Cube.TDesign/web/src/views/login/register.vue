<!--
  注册页：按 LoginConfig.register 的能力开关渲染账号/手机/邮箱页签。
  开启邮箱或手机验证时，注册成功后不直接登录，而是提示激活并提供重发入口。
-->
<template>
  <div class="register-wrap">
    <t-card class="register-card" :bordered="false">
      <template #header>
        <div class="register-header">
          <h2>{{ $t('注册账号') }}</h2>
          <p v-if="siteName" class="register-sub">{{ siteName }}</p>
        </div>
      </template>

      <t-alert v-if="!configReady" theme="info" :message="$t('正在读取注册配置...')" />
      <t-alert v-else-if="!registerEnabled" theme="warning" :message="$t('站点未开放自助注册，请联系管理员开通账号')" />

      <template v-else-if="activation">
        <t-alert theme="success" :message="$t('注册成功，请先完成账号激活')" />
        <div class="activation-block">
          <p>{{ $t('激活信息已发送到：') }}{{ activation.target }}</p>
          <p v-if="activation.channels.length">{{ $t('渠道：') }}{{ activation.channels.join('、') }}</p>
          <t-space>
            <t-button theme="primary" :loading="resending" @click="resendActivation">{{ $t('重新发送激活信息') }}</t-button>
            <t-button variant="outline" @click="router.push('/activate')">{{ $t('去激活页') }}</t-button>
            <t-button variant="text" @click="router.push('/login')">{{ $t('返回登录') }}</t-button>
          </t-space>
        </div>
      </template>

      <template v-else>
        <t-tabs v-if="!oauthMode && tabList.length > 1" v-model="activeTab">
          <t-tab-panel v-for="tab in tabList" :key="tab.value" :value="tab.value" :label="tab.label" />
        </t-tabs>

        <t-alert v-if="oauthMode" theme="info" :message="$t('第三方账号首次登录，请补全密码完成本地账号创建')" style="margin-bottom: 12px" />
        <t-alert v-if="requireMailVerify && !oauthMode" theme="warning" :message="$t('站点要求邮箱验证：注册后需先完成邮箱激活才能登录')" style="margin-bottom: 12px" />
        <t-alert v-if="requireMobileVerify && !oauthMode" theme="warning" :message="$t('站点要求手机验证：注册后需先完成手机激活才能登录')" style="margin-bottom: 12px" />
        <t-alert v-if="error" theme="error" :message="error" style="margin-bottom: 12px" />

        <t-form :label-width="0">
          <t-form-item v-if="activeTab === 'password' || oauthMode">
            <t-input v-model="form.username" :placeholder="$t('用户名')" :readonly="oauthMode" clearable />
          </t-form-item>
          <t-form-item v-if="activeTab === 'password' || activeTab === 'mail' || oauthMode">
            <t-input v-model="form.email" :placeholder="$t('邮箱（用于激活与找回密码）')" clearable />
          </t-form-item>

          <t-form-item v-if="activeTab === 'mobile'">
            <t-input v-model="form.mobile" :placeholder="$t('手机号')" clearable>
              <template #suffix>
                <t-button variant="text" :disabled="countdown > 0" :loading="sending" @click="sendCode('Sms')">
                  {{ countdown > 0 ? `${countdown}s` : '发送验证码' }}
                </t-button>
              </template>
            </t-input>
          </t-form-item>

          <t-form-item v-if="activeTab === 'mail'">
            <t-input v-model="form.emailCodeTarget" :placeholder="$t('邮箱地址')" clearable>
              <template #suffix>
                <t-button variant="text" :disabled="countdown > 0" :loading="sending" @click="sendCode('Mail')">
                  {{ countdown > 0 ? `${countdown}s` : '发送验证码' }}
                </t-button>
              </template>
            </t-input>
          </t-form-item>

          <t-form-item v-if="activeTab === 'mobile' || activeTab === 'mail'">
            <t-input v-model="form.code" :placeholder="$t('验证码')" clearable />
          </t-form-item>
          <t-form-item v-if="showCaptcha">
            <div class="captcha-row">
              <t-input v-model="captchaCode" :placeholder="$t('图形验证码')" class="captcha-input" clearable />
              <div class="captcha-image" :title="$t('点击刷新')" @click="loadCaptcha">
                <img v-if="captchaImageSrc" :src="captchaImageSrc" alt="验证码" />
                <span v-else v-html="captchaSvg"></span>
              </div>
            </div>
          </t-form-item>
          <t-form-item><t-input v-model="form.password" type="password" :placeholder="$t('密码')" clearable /></t-form-item>
          <t-form-item><t-input v-model="form.confirmPassword" type="password" :placeholder="$t('确认密码')" clearable /></t-form-item>
          <t-form-item>
            <t-button theme="primary" block :loading="loading" :disabled="rateLimit > 0" @click="onSubmit">
              {{ oauthMode ? '完成绑定并登录' : '立即注册' }}
            </t-button>
          </t-form-item>
        </t-form>
      </template>

      <div class="register-footer-link">
        <span>{{ $t('已有账号？') }}</span>
        <t-link theme="primary" @click="router.push('/login')">{{ $t('去登录') }}</t-link>
      </div>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { AuthCategory, LoginConfig, SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { acceptLoginSession, extractRefreshToken } from '@/utils/tokenRefresh';
import { classifyAuthError } from '@/utils/authResult';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';

const router = useRouter();
const route = useRoute();

type RegisterTab = 'password' | 'mobile' | 'mail';

const activeTab = ref<RegisterTab>('password');
const oauthMode = ref(false);
const configReady = ref(false);
const loading = ref(false);
const sending = ref(false);
const resending = ref(false);
const countdown = ref(0);
const rateLimit = ref(0);
const error = ref('');
const config = ref<LoginConfig | null>(null);
const siteName = ref('');
const showCaptcha = ref(false);
const captchaId = ref('');
const captchaSvg = ref('');
const captchaImageSrc = ref('');
const captchaCode = ref('');
const activation = ref<{ target: string; channels: string[] } | null>(null);

const form = reactive({
  username: '',
  email: '',
  mobile: '',
  emailCodeTarget: '',
  code: '',
  password: '',
  confirmPassword: '',
  oauthToken: '',
});

let timer: ReturnType<typeof setInterval> | null = null;
let rateTimer: ReturnType<typeof setInterval> | null = null;

const registerEnabled = computed(() => config.value?.register?.enabled !== false);
const requireMailVerify = computed(() => config.value?.register?.requireMailVerify === true);
const requireMobileVerify = computed(() => config.value?.register?.requireMobileVerify === true);

/** 页签完全由后端下发的 register.* 开关决定 */
const tabList = computed<Array<{ value: RegisterTab; label: string }>>(() => {
  const register = config.value?.register;
  const list: Array<{ value: RegisterTab; label: string }> = [];
  if (register?.password !== false) list.push({ value: 'password', label: '账号注册' });
  if (register?.sms === true) list.push({ value: 'mobile', label: '手机注册' });
  if (register?.mail === true) list.push({ value: 'mail', label: '邮箱注册' });
  return list;
});

async function loadCaptcha() {
  try {
    const res = await api.user.getCaptcha();
    captchaId.value = res.data?.captchaId ?? '';
    const image = String(res.data?.image ?? '');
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

const startCountdown = () => {
  if (timer) clearInterval(timer);
  countdown.value = 60;
  timer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 1000);
};

function startRateLimit(seconds: number) {
  rateLimit.value = Math.max(1, Math.min(600, Math.round(seconds || 60)));
  if (rateTimer) clearInterval(rateTimer);
  rateTimer = setInterval(() => {
    rateLimit.value -= 1;
    if (rateLimit.value <= 0 && rateTimer) {
      clearInterval(rateTimer);
      rateTimer = null;
      rateLimit.value = 0;
    }
  }, 1000);
}

const sendCode = async (channel: 'Sms' | 'Mail') => {
  const username = channel === 'Sms' ? form.mobile : form.emailCodeTarget;
  if (!username) {
    error.value = channel === 'Sms' ? '请输入手机号' : '请输入邮箱地址';
    return;
  }
  sending.value = true;
  error.value = '';
  try {
    await api.user.sendCode({
      channel,
      username,
      action: 'register',
      captchaId: captchaId.value || undefined,
      captchaCode: captchaCode.value || undefined,
    });
    startCountdown();
  } catch (err: unknown) {
    const outcome = classifyAuthError(err);
    error.value = outcome.message || '发送失败';
    MessagePlugin.error(error.value);
    if (outcome.kind === 'captcha') {
      showCaptcha.value = true;
      await loadCaptcha();
    } else if (outcome.kind === 'rateLimited') {
      startRateLimit(outcome.retryAfter ?? 60);
    }
  } finally {
    sending.value = false;
  }
};

const fail = (message: string) => {
  error.value = message;
  MessagePlugin.warning(message);
};

const onSubmit = async () => {
  if (!form.password || !form.confirmPassword) {
    fail('请输入密码和确认密码');
    return;
  }
  const ruleError = validatePassword(form.password, config.value?.security) ?? validatePasswordConfirm(form.password, form.confirmPassword);
  if (ruleError) {
    fail(ruleError);
    return;
  }
  if (activeTab.value === 'password' && !oauthMode.value && !form.username) {
    fail('请输入用户名');
    return;
  }
  if (requireMailVerify.value && (activeTab.value === 'password' || oauthMode.value) && !form.email) {
    fail('请输入邮箱，激活后才能登录');
    return;
  }
  if (activeTab.value === 'mobile' && (!form.mobile || !form.code)) {
    fail('请填写手机号和验证码');
    return;
  }
  if (activeTab.value === 'mail' && (!form.emailCodeTarget || !form.code)) {
    fail('请填写邮箱和验证码');
    return;
  }
  if (showCaptcha.value && !captchaCode.value) {
    fail('请输入图形验证码');
    return;
  }

  const captcha = showCaptcha.value ? { captchaId: captchaId.value, captchaCode: captchaCode.value } : {};
  const payload = oauthMode.value
    ? {
        category: 'oauth' as AuthCategory,
        oauthToken: form.oauthToken,
        username: form.username,
        email: form.email,
        password: form.password,
        confirmPassword: form.confirmPassword,
        ...captcha,
      }
      : activeTab.value === 'mobile'
        ? {
            category: 'mobile' as AuthCategory,
            username: form.username || form.mobile,
            mobile: form.mobile,
            email: form.email,
            code: form.code,
            password: form.password,
            confirmPassword: form.confirmPassword,
            ...captcha,
          }
        : activeTab.value === 'mail'
          ? {
              category: 'mail' as AuthCategory,
              username: form.username || form.emailCodeTarget,
              email: form.emailCodeTarget,
              code: form.code,
              password: form.password,
              confirmPassword: form.confirmPassword,
              ...captcha,
            }
          : {
              // 账号密码注册不传 category，后端默认 AuthCategory.Password；
              // 传空串会让枚举绑定失败（400 JSON 格式错误）
              username: form.username,
              email: form.email,
              password: form.password,
              confirmPassword: form.confirmPassword,
              ...captcha,
            };

  loading.value = true;
  error.value = '';
  try {
    const res = await api.user.register(payload as never);
    const data = (res.data ?? {}) as {
      accessToken?: string;
      token?: string;
      expireIn?: number;
      pendingActivation?: boolean;
      channels?: string[];
      targets?: string[];
    };
    const token = data.accessToken || data.token;
    if (token) {
    api.tokenManager.setToken(token, data.expireIn);
    // 注册后的自动登录不建立自动续期会话，并撤销此前可能遗留的续期凭据
    acceptLoginSession(extractRefreshToken(data as Record<string, unknown>), false);
    MessagePlugin.success($t('注册成功'));
      await router.push('/');
      return;
    }
    if (data.pendingActivation) {
      const target = (data.targets ?? [])[0] || form.email || form.mobile || form.emailCodeTarget || form.username;
      activation.value = { target, channels: (data.channels ?? []).map(String) };
      MessagePlugin.success($t('注册成功，请完成激活'));
      return;
    }
    if (/激活|activate/i.test(res.message ?? '')) {
      const target = form.email || form.mobile || form.emailCodeTarget || form.username;
      activation.value = { target, channels: [] };
      MessagePlugin.success($t('注册成功，请完成激活'));
      return;
    }
    MessagePlugin.success($t('注册成功，请登录'));
    await router.push('/login');
  } catch (err: unknown) {
    const outcome = classifyAuthError(err);
    error.value = outcome.message || '注册失败';
    MessagePlugin.error(error.value);
    if (outcome.kind === 'captcha') {
      showCaptcha.value = true;
      await loadCaptcha();
    } else if (outcome.kind === 'rateLimited') {
      startRateLimit(outcome.retryAfter ?? 60);
    }
  } finally {
    loading.value = false;
  }
};

async function resendActivation() {
  if (!activation.value) return;
  resending.value = true;
  try {
    const channel = activation.value.channels[0] === 'sms' ? 'Sms' : 'Mail';
    await api.user.sendActivateCode(channel, activation.value.target);
    MessagePlugin.success($t('激活信息已发送'));
  } catch (err: unknown) {
    MessagePlugin.error(classifyAuthError(err).message || '发送失败');
  } finally {
    resending.value = false;
  }
}

onMounted(async () => {
  try {
    const [cfg, site] = await Promise.all([api.user.getLoginConfig(), api.site.getSite().catch(() => null)]);
    config.value = cfg.data;
    siteName.value = (site?.data as SiteConfig | null)?.name || '';
    if (cfg.data?.register?.captcha) {
      showCaptcha.value = true;
      await loadCaptcha();
    }
  } catch {
    /* 配置失败时按默认放开账号注册 */
  } finally {
    configReady.value = true;
  }

  if (!tabList.value.some((tab) => tab.value === activeTab.value)) activeTab.value = tabList.value[0]?.value ?? 'password';

  const oauthToken = (route.query.oauthToken as string) || '';
  if (!oauthToken) return;
  oauthMode.value = true;
  form.oauthToken = oauthToken;
  try {
    const rs = await api.user.getOAuthPendingInfo(oauthToken);
    form.username = rs.data?.username || '';
    form.email = rs.data?.email || '';
    form.mobile = rs.data?.mobile || '';
  } catch {
    error.value = 'OAuth 预填信息已过期，请重新发起登录';
  }
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
  if (rateTimer) clearInterval(rateTimer);
});
</script>

<style scoped>
.register-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #0052d9 0%, #0077ff 100%);
}
.register-card {
  width: 460px;
  border-radius: 8px;
}
.register-header {
  text-align: center;
}
.register-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.register-sub {
  margin: 0;
  color: var(--td-text-color-placeholder);
  font-size: 13px;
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
.activation-block {
  margin-top: 12px;
  font-size: 13px;
  color: var(--td-text-color-secondary);
  line-height: 1.6;
}
.register-footer-link {
  text-align: center;
  margin-top: 10px;
  color: var(--td-text-color-placeholder);
}
</style>
