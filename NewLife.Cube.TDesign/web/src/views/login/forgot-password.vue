<!--
  找回密码：按账号格式自动选择短信/邮件渠道，两步（发送验证码 → 设置新密码）重置。
  渠道能力由 LoginConfig.login.sms / login.mail 控制。
-->
<template>
  <div class="forgot-wrap">
    <t-card class="forgot-card" :bordered="false">
      <template #header>
        <div class="forgot-header">
          <h2>{{ $t('重置密码') }}</h2>
          <p v-if="siteName" class="forgot-sub">{{ siteName }}</p>
        </div>
      </template>

      <t-steps :current="step === 'input' ? 0 : 1" class="forgot-steps">
        <t-step-item :title="$t('验证账号')" />
        <t-step-item :title="$t('设置新密码')" />
      </t-steps>

      <t-alert v-if="error" theme="error" :message="error" style="margin-bottom: 16px" />

      <!-- 步骤一：输入账号并发送验证码 -->
      <template v-if="step === 'input'">
        <t-form :label-width="0">
          <t-form-item>
            <t-input v-model="form.username" :placeholder="$t('请输入手机号或邮箱')" size="large" clearable @blur="detectChannel" @change="detectChannel" />
          </t-form-item>
          <t-form-item>
            <t-radio-group v-model="form.channel" variant="default-filled" :disabled="!channelOptions.length">
              <t-radio-button v-for="option in channelOptions" :key="option.value" :value="option.value">{{ option.label }}</t-radio-button>
            </t-radio-group>
          </t-form-item>
          <p class="channel-tip">{{ $t('渠道：') }}{{ form.channel === 'Sms' ? '短信验证码' : '邮件验证码' }}{{ $t('（按账号格式自动识别）') }}</p>
          <t-form-item>
            <t-button theme="primary" block size="large" :loading="sending" @click="onSendCode">{{ $t('发送验证码') }}</t-button>
          </t-form-item>
          <t-form-item>
            <t-link theme="primary" @click="router.push('/login')">{{ $t('返回登录') }}</t-link>
          </t-form-item>
        </t-form>
      </template>

      <!-- 步骤二：输入验证码与新密码 -->
      <template v-else>
        <t-form :label-width="0">
          <t-form-item>
            <t-input v-model="form.code" :placeholder="$t('请输入验证码')" size="large" clearable>
              <template #suffix>
                <t-button variant="text" :disabled="countdown > 0" :loading="sending" @click="onResend">
                  {{ countdown > 0 ? `${countdown}s` : '重新发送' }}
                </t-button>
              </template>
            </t-input>
          </t-form-item>
          <t-form-item>
            <t-input v-model="form.newPassword" type="password" :placeholder="$t('请输入新密码')" size="large" clearable />
          </t-form-item>
          <t-form-item>
            <t-input v-model="form.confirmPassword" type="password" :placeholder="$t('请再次输入新密码')" size="large" clearable />
          </t-form-item>
          <p v-if="passwordHint" class="password-hint">{{ passwordHint }}</p>
          <t-form-item>
            <t-button theme="primary" block size="large" :loading="submitting" @click="onConfirmReset">{{ $t('确认重置') }}</t-button>
          </t-form-item>
          <t-form-item>
            <t-space>
              <t-link @click="step = 'input'">{{ $t('上一步') }}</t-link>
              <t-divider layout="vertical" />
              <t-link theme="primary" @click="router.push('/login')">{{ $t('返回登录') }}</t-link>
            </t-space>
          </t-form-item>
        </t-form>
      </template>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { LoginConfig, SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import { classifyAuthError } from '@/utils/authResult';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';

const router = useRouter();

const step = ref<'input' | 'verify'>('input');
const sending = ref(false);
const submitting = ref(false);
const countdown = ref(0);
const error = ref('');
const config = ref<LoginConfig | null>(null);
const siteName = ref('');

const form = reactive({
  username: '',
  channel: 'Sms' as 'Sms' | 'Mail',
  code: '',
  newPassword: '',
  confirmPassword: '',
});

let _timer: ReturnType<typeof setInterval> | null = null;

/** 渠道能力：短信/邮件任一关闭时隐藏对应选项 */
const channelOptions = computed(() => {
  const login = config.value?.login;
  const list: Array<{ value: 'Sms' | 'Mail'; label: string }> = [];
  if (login?.sms === true) list.push({ value: 'Sms', label: '短信验证码' });
  if (login?.mail === true) list.push({ value: 'Mail', label: '邮箱验证码' });
  if (!list.length) list.push({ value: 'Sms', label: '短信验证码' }, { value: 'Mail', label: '邮箱验证码' });
  return list;
});

const passwordHint = computed(() => {
  const security = config.value?.security;
  if (security?.passwordComplexity && security.passwordStrength && security.passwordStrength !== '*') return `密码要求：${security.passwordStrength}`;
  return '密码不少于 6 位';
});

/** 按账号格式自动识别短信/邮件渠道 */
function detectChannel() {
  const text = form.username.trim();
  if (!text) return;
  const isMail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);
  const isMobile = /^1[3-9]\d{9}$/.test(text);
  if (isMail && channelOptions.value.some((item) => item.value === 'Mail')) form.channel = 'Mail';
  else if (isMobile && channelOptions.value.some((item) => item.value === 'Sms')) form.channel = 'Sms';
}

const startCountdown = (seconds = 60) => {
  if (_timer) clearInterval(_timer);
  countdown.value = seconds;
  _timer = setInterval(() => {
    countdown.value -= 1;
    if (countdown.value <= 0) {
      clearInterval(_timer!);
      _timer = null;
    }
  }, 1000);
};

const onSendCode = async () => {
  detectChannel();
  if (!form.username) {
    MessagePlugin.warning($t('请输入手机号或邮箱'));
    return;
  }
  sending.value = true;
  error.value = '';
  try {
    await api.user.sendCode({ channel: form.channel, username: form.username.trim(), action: 'reset' });
    step.value = 'verify';
    startCountdown();
    MessagePlugin.success($t('验证码已发送'));
  } catch (e: unknown) {
    error.value = classifyAuthError(e).message || '发送失败，请稍后重试';
    MessagePlugin.error(error.value);
  } finally {
    sending.value = false;
  }
};

const onResend = async () => {
  if (countdown.value > 0) return;
  sending.value = true;
  error.value = '';
  try {
    await api.user.sendCode({ channel: form.channel, username: form.username.trim(), action: 'reset' });
    startCountdown();
    MessagePlugin.success($t('验证码已重新发送'));
  } catch (e: unknown) {
    MessagePlugin.error(classifyAuthError(e).message || '发送失败');
  } finally {
    sending.value = false;
  }
};

const onConfirmReset = async () => {
  if (!form.code) {
    error.value = '请输入验证码';
    return;
  }
  const ruleError = validatePassword(form.newPassword, config.value?.security) ?? validatePasswordConfirm(form.newPassword, form.confirmPassword);
  if (ruleError) {
    error.value = ruleError;
    return;
  }
  submitting.value = true;
  error.value = '';
  try {
    await api.user.resetPassword({
      username: form.username.trim(),
      code: form.code.trim(),
      newPassword: form.newPassword,
      confirmPassword: form.confirmPassword,
    });
    MessagePlugin.success($t('密码重置成功，请重新登录'));
    router.push('/login');
  } catch (e: unknown) {
    const outcome = classifyAuthError(e);
    error.value = outcome.message || '重置失败，请重试';
  } finally {
    submitting.value = false;
  }
};

onMounted(async () => {
  try {
    const [cfg, site] = await Promise.all([api.user.getLoginConfig(), api.site.getSite().catch(() => null)]);
    config.value = cfg.data;
    siteName.value = (site?.data as SiteConfig | null)?.name || '';
    if (!channelOptions.value.some((item) => item.value === form.channel)) form.channel = channelOptions.value[0]?.value ?? 'Sms';
  } catch {
    /* 配置失败时保留默认渠道 */
  }
});

onBeforeUnmount(() => {
  if (_timer) clearInterval(_timer);
});
</script>

<style scoped>
.forgot-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: var(--td-bg-color-page, #f0f2f5);
}
.forgot-card {
  width: 460px;
  border-radius: 8px;
}
.forgot-header {
  text-align: center;
}
.forgot-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
  font-weight: 700;
}
.forgot-sub {
  margin: 0;
  color: var(--td-text-color-placeholder);
  font-size: 13px;
}
.forgot-steps {
  margin-bottom: 20px;
}
.channel-tip,
.password-hint {
  margin: -8px 0 12px;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
}
</style>
