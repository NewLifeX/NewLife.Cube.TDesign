<template>
  <div class="activate-wrap">
    <t-card class="activate-card" :bordered="false">
      <div class="activate-header">
        <h2>{{ $t('账号激活') }}</h2>
        <p v-if="siteName" class="activate-sub">{{ siteName }}</p>
      </div>

      <t-loading :loading="linking" size="small" style="width: 100%">
        <StatusPage
          v-if="linkResult"
          :code="linkResult.success ? 'OK' : '!'"
          :title="linkResult.title"
          :description="linkResult.subtitle"
        >
          <t-button theme="primary" @click="router.push('/login')">{{ $t('去登录') }}</t-button>
        </StatusPage>

        <template v-else>
          <t-alert v-if="message" :theme="success ? 'success' : 'error'" :message="message" class="activate-alert" />
          <t-form :label-width="0" style="margin-top: 12px">
            <t-form-item :label="$t('激活渠道')">
              <t-radio-group v-model="form.channel" variant="default-filled">
                <t-radio-button value="mail">{{ $t('邮箱') }}</t-radio-button>
                <t-radio-button value="sms">{{ $t('手机') }}</t-radio-button>
              </t-radio-group>
            </t-form-item>
            <t-form-item :label="$t('邮箱或手机号')">
              <t-input v-model="form.account" :placeholder="$t('请输入注册时使用的邮箱或手机号')" clearable />
            </t-form-item>
            <t-form-item :label="$t('验证码')">
              <t-input v-model="form.code" :placeholder="$t('请输入验证码')" clearable>
                <template #suffix>
                  <t-button variant="text" :disabled="countdown > 0" :loading="sending" @click="resend">
                    {{ countdown > 0 ? `${countdown}s` : '获取验证码' }}
                  </t-button>
                </template>
              </t-input>
            </t-form-item>
            <t-form-item>
              <t-button theme="primary" block :loading="activating" @click="activate">{{ $t('激活账号') }}</t-button>
            </t-form-item>
            <t-form-item>
              <t-link theme="primary" @click="router.push('/login')">{{ $t('返回登录') }}</t-link>
            </t-form-item>
          </t-form>
        </template>
      </t-loading>
    </t-card>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { SiteConfig } from '@newlifex/cube';
import { api } from '@/api';
import StatusPage from '@/components/StatusPage.vue';

const route = useRoute();
const router = useRouter();
const siteConfig = ref<SiteConfig | null>(null);
const linking = ref(false);
const linkResult = ref<{ success: boolean; title: string; subtitle: string } | null>(null);
const activating = ref(false);
const sending = ref(false);
const countdown = ref(0);
const success = ref(false);
const message = ref('');
const siteName = computed(() => siteConfig.value?.name || '');
let timer: ReturnType<typeof setInterval> | null = null;

const form = reactive({
  channel: 'mail' as 'mail' | 'sms',
  account: '',
  code: '',
});

async function activateByLink(token: string, account: string) {
  linking.value = true;
  try {
    const res = await api.user.activateByLink(token, account);
    const ok = res.code === 0 && !!res.data?.activated;
    linkResult.value = {
      success: ok,
      title: ok ? '激活成功' : '激活失败',
      subtitle: ok ? '账号已激活，请使用新账号登录' : res.message || '激活链接无效或已过期',
    };
  } catch (ex) {
    linkResult.value = { success: false, title: '激活失败', subtitle: ex instanceof Error ? ex.message : '激活链接无效或已过期' };
  } finally {
    linking.value = false;
  }
}

async function activate() {
  if (!form.account || !form.code) {
    MessagePlugin.warning($t('请填写邮箱/手机号与验证码'));
    return;
  }
  activating.value = true;
  message.value = '';
  try {
    const res = await api.user.activateByCode({ channel: form.channel, account: form.account, code: form.code });
    success.value = res.code === 0 && !!res.data?.activated;
    message.value = success.value ? '激活成功，请使用该账号登录' : res.message || '激活失败';
    if (success.value) {
      MessagePlugin.success($t('激活成功'));
      await router.push('/login');
    }
  } catch (ex) {
    success.value = false;
    message.value = ex instanceof Error ? ex.message : '激活失败';
  } finally {
    activating.value = false;
  }
}

async function resend() {
  if (!form.account) {
    MessagePlugin.warning($t('请输入邮箱或手机号'));
    return;
  }
  sending.value = true;
  try {
    const res = await api.user.sendActivateCode(form.channel, form.account);
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '发送失败');
      return;
    }
    MessagePlugin.success($t('激活信息已发送'));
    countdown.value = 60;
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      countdown.value -= 1;
      if (countdown.value <= 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    }, 1000);
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '发送失败');
  } finally {
    sending.value = false;
  }
}

onMounted(async () => {
  try {
    const siteRes = await api.site.getSite().catch(() => null);
    siteConfig.value = siteRes?.data ?? null;
  } catch {
    /* ignore */
  }

  const token = String(route.query.token ?? '');
  const account = String(route.query.account ?? route.query.user ?? '');
  form.account = account;
  if (token && account) await activateByLink(token, account);
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});
</script>

<style scoped>
.activate-wrap {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  background: var(--td-bg-color-page);
}
.activate-card {
  width: 440px;
}
.activate-header {
  text-align: center;
  margin-bottom: 16px;
}
.activate-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.activate-sub {
  margin: 0;
  color: var(--td-text-color-placeholder);
  font-size: 13px;
}
.activate-alert {
  margin-bottom: 12px;
}
</style>
