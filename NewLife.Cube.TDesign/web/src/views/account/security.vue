<template>
  <div class="security-page">
    <t-loading :loading="loading" size="small" style="width: 100%">
      <div class="security-stack">
        <t-card title="账号安全">
          <t-descriptions :column="2" bordered size="small">
            <t-descriptions-item label="用户名">{{ profile?.name || '-' }}</t-descriptions-item>
            <t-descriptions-item label="角色">{{ profile?.roleName || '-' }}</t-descriptions-item>
            <t-descriptions-item label="邮箱">
              <span>{{ profile?.mail || '未绑定' }}</span>
              <t-tag v-if="profile?.mail" :theme="profile.mailVerified ? 'success' : 'warning'" variant="light" class="verify-tag">
                {{ profile.mailVerified ? '已验证' : '未验证' }}
              </t-tag>
            </t-descriptions-item>
            <t-descriptions-item label="手机">
              <span>{{ profile?.mobile || '未绑定' }}</span>
              <t-tag v-if="profile?.mobile" :theme="profile.mobileVerified ? 'success' : 'warning'" variant="light" class="verify-tag">
                {{ profile.mobileVerified ? '已验证' : '未验证' }}
              </t-tag>
            </t-descriptions-item>
          </t-descriptions>

          <t-divider align="left">验证 / 更换联系方式</t-divider>
          <div class="inline-form">
            <t-select v-model="contactForm.channel" style="width: 110px">
              <t-option value="mail" label="邮箱" />
              <t-option value="sms" label="手机" />
            </t-select>
            <t-input v-model="contactForm.account" placeholder="请输入邮箱或手机号" clearable style="width: 220px" />
            <t-input v-model="contactForm.code" placeholder="验证码" clearable style="width: 140px">
              <template #suffix>
                <t-button variant="text" :disabled="contactCountdown > 0" @click="sendContactCode">
                  {{ contactCountdown > 0 ? `${contactCountdown}s` : '获取验证码' }}
                </t-button>
              </template>
            </t-input>
            <t-button theme="primary" :loading="verifying" @click="verifyContact">提交验证</t-button>
          </div>
        </t-card>

        <t-card title="修改密码">
          <t-alert v-if="passwordError" theme="error" :message="passwordError" class="security-alert" />
          <div class="password-grid">
            <t-input v-model="passwordForm.oldPassword" type="password" placeholder="原密码（SSO 登录可留空）" clearable />
            <t-input v-model="passwordForm.newPassword" type="password" placeholder="新密码" clearable />
            <t-input v-model="passwordForm.newPassword2" type="password" placeholder="确认新密码" clearable />
          </div>
          <t-button theme="primary" class="security-action" :loading="changing" @click="changePassword">修改密码</t-button>
          <p class="security-hint">密码要求：{{ passwordRuleText }}</p>
        </t-card>

        <t-card title="二步验证（MFA）">
          <t-alert v-if="!mfaAvailable" theme="info" message="站点未开放二步验证" />
          <template v-else>
            <div class="security-row">
              <span>状态：</span>
              <t-tag :theme="mfaEnabled ? 'success' : 'default'" variant="light">{{ mfaEnabled ? '已开启' : '未开启' }}</t-tag>
              <t-button v-if="!mfaEnabled" theme="primary" size="small" @click="startMfaSetup">启用</t-button>
              <t-button v-else theme="danger" variant="outline" size="small" @click="openMfaDisable">禁用</t-button>
            </div>

            <t-dialog v-model:visible="mfaSetupVisible" header="启用二步验证" width="520px" :footer="false">
              <t-alert theme="info" message="使用 Authenticator App 扫描或手动录入密钥后，输入第一个验证码完成启用" class="security-alert" />
              <t-descriptions :column="1" bordered size="small">
                <t-descriptions-item label="密钥">{{ mfaSecret }}</t-descriptions-item>
                <t-descriptions-item label="二维码 URI">{{ mfaQrCodeUri }}</t-descriptions-item>
              </t-descriptions>
              <t-input v-model="mfaCode" placeholder="请输入 6 位验证码" clearable class="security-action" />
              <t-space>
                <t-button theme="primary" :loading="mfaActivating" @click="activateMfa">确认启用</t-button>
                <t-button variant="outline" @click="mfaSetupVisible = false">取消</t-button>
              </t-space>
            </t-dialog>

            <t-dialog v-model:visible="mfaDisableVisible" header="禁用二步验证" width="420px" :footer="false">
              <t-input v-model="mfaCode" placeholder="请输入当前验证码" clearable />
              <div class="dialog-actions">
                <t-button variant="outline" @click="mfaDisableVisible = false">取消</t-button>
                <t-button theme="danger" :loading="mfaDisabling" @click="disableMfa">确认禁用</t-button>
              </div>
            </t-dialog>
          </template>
        </t-card>

        <t-card title="第三方账号绑定">
          <t-empty v-if="!binds?.connects?.length" size="small" description="暂无已绑定账号" />
          <div v-else class="bind-list">
            <div v-for="record in binds.connects" :key="record.provider" class="bind-row">
              <span class="bind-provider">{{ record.provider }}</span>
              <span class="bind-name">{{ record.nickName || '-' }}</span>
              <span class="bind-time">{{ record.createTime || '' }}</span>
              <t-button theme="danger" variant="text" size="small" @click="unbind(record)">解绑</t-button>
            </div>
          </div>
          <div v-if="bindablePlatforms.length" class="bind-platforms">
            <span class="bind-label">可绑定平台：</span>
            <div class="bind-platform" v-for="item in bindablePlatforms" :key="item.name">
              <span>{{ item.nickName || item.name }}</span>
              <t-button size="small" variant="outline" @click="bind(item.name || '')">绑定</t-button>
            </div>
          </div>
          <div v-else class="bind-platforms">
            <span class="bind-label">可绑定平台：暂无（管理员未配置 OAuth 平台）</span>
          </div>
        </t-card>

        <t-card title="注销账号" class="danger-card">
          <t-alert theme="error" message="注销账号不可恢复：账号将被禁用，个性化数据将被清空" />
          <t-button theme="danger" class="security-action" @click="closeAccount">注销账号</t-button>
        </t-card>
      </div>
    </t-loading>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import type { BindsResult, LoginConfig, UserInfo } from '@newlifex/cube';
import { api } from '@/api';
import { validatePassword, validatePasswordConfirm } from '@/utils/password';

const router = useRouter();
const loading = ref(false);
const profile = ref<UserInfo | null>(null);
const config = ref<LoginConfig | null>(null);

// 联系方式验证
const contactForm = reactive({ channel: 'mail' as 'mail' | 'sms', account: '', code: '' });
const contactCountdown = ref(0);
const verifying = ref(false);
let contactTimer: ReturnType<typeof setInterval> | null = null;

// 修改密码
const passwordForm = reactive({ oldPassword: '', newPassword: '', newPassword2: '' });
const passwordError = ref('');
const changing = ref(false);

// MFA
const mfaAvailable = ref(false);
const mfaEnabled = ref(false);
const mfaSetupVisible = ref(false);
const mfaDisableVisible = ref(false);
const mfaSecret = ref('');
const mfaQrCodeUri = ref('');
const mfaCode = ref('');
const mfaActivating = ref(false);
const mfaDisabling = ref(false);

/** 密码规则提示：读取站点安全策略，避免前端硬编码 */
const passwordRuleText = computed(() => {
  const security = config.value?.security;
  if (security?.passwordComplexity && security.passwordStrength && security.passwordStrength !== '*') return security.passwordStrength;
  return '不少于 6 位';
});

// 第三方绑定
const binds = ref<BindsResult | null>(null);
const boundProviders = computed(() =>
  new Set((binds.value?.connects ?? []).filter((item) => item.enable !== false).map((item) => String(item.provider ?? '').toLowerCase())),
);
const bindablePlatforms = computed(() =>
  (binds.value?.oAuthItems ?? []).filter(
    (item) => item.enable !== false && item.visible !== false && !boundProviders.value.has(String(item.name ?? '').toLowerCase()),
  ),
);

async function load() {
  loading.value = true;
  try {
    const [profileRes, configRes, bindsRes, statusRes] = await Promise.all([
      api.user.profile(),
      api.user.getLoginConfig().catch(() => null),
      api.user.binds().catch(() => null),
      api.user.mfaStatus().catch(() => null),
    ]);
    profile.value = profileRes.data;
    config.value = configRes?.data ?? null;
    binds.value = bindsRes?.data ?? null;
    mfaAvailable.value = statusRes?.data?.available ?? config.value?.security?.mfaAvailable ?? false;
    mfaEnabled.value = statusRes?.data?.enabled ?? false;
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '安全信息加载失败');
  } finally {
    loading.value = false;
  }
}

async function sendContactCode() {
  if (!contactForm.account) {
    MessagePlugin.warning('请输入邮箱或手机号');
    return;
  }
  try {
    const res = await api.user.sendCode({
      channel: contactForm.channel === 'mail' ? 'Mail' : 'Sms',
      username: contactForm.account,
      action: 'bind',
    });
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '发送失败');
      return;
    }
    MessagePlugin.success('验证码已发送');
    contactCountdown.value = 60;
    if (contactTimer) clearInterval(contactTimer);
    contactTimer = setInterval(() => {
      contactCountdown.value -= 1;
      if (contactCountdown.value <= 0 && contactTimer) {
        clearInterval(contactTimer);
        contactTimer = null;
      }
    }, 1000);
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '发送失败');
  }
}

async function verifyContact() {
  if (!contactForm.account || !contactForm.code) {
    MessagePlugin.warning('请填写新账号与验证码');
    return;
  }
  verifying.value = true;
  try {
    const res = await api.user.verifyContact({
      channel: contactForm.channel,
      account: contactForm.account,
      code: contactForm.code,
    });
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '验证失败');
      return;
    }
    MessagePlugin.success('联系方式已验证');
    contactForm.code = '';
    await load();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '验证失败');
  } finally {
    verifying.value = false;
  }
}

async function changePassword() {
  passwordError.value = '';
  const passwordRuleError = validatePassword(passwordForm.newPassword, config.value?.security);
  if (passwordRuleError) {
    passwordError.value = passwordRuleError;
    return;
  }
  const confirmError = validatePasswordConfirm(passwordForm.newPassword, passwordForm.newPassword2);
  if (confirmError) {
    passwordError.value = confirmError;
    return;
  }
  changing.value = true;
  try {
    const res = await api.user.changePassword({ ...passwordForm });
    if (res.code !== 0) {
      passwordError.value = res.message || '修改失败';
      return;
    }
    MessagePlugin.success('密码修改成功');
    passwordForm.oldPassword = '';
    passwordForm.newPassword = '';
    passwordForm.newPassword2 = '';
  } catch (ex) {
    passwordError.value = ex instanceof Error ? ex.message : '修改失败';
  } finally {
    changing.value = false;
  }
}

async function startMfaSetup() {
  try {
    const res = await api.user.mfaSetup();
    if (res.code !== 0 || !res.data) {
      MessagePlugin.error(res.message || '初始化失败');
      return;
    }
    mfaSecret.value = res.data.secret;
    mfaQrCodeUri.value = res.data.qrCodeUri;
    mfaCode.value = '';
    mfaSetupVisible.value = true;
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '初始化失败');
  }
}

async function activateMfa() {
  if (!mfaCode.value) {
    MessagePlugin.warning('请输入验证码');
    return;
  }
  mfaActivating.value = true;
  try {
    const res = await api.user.mfaActivate(mfaCode.value);
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '启用失败');
      return;
    }
    mfaSetupVisible.value = false;
    mfaEnabled.value = true;
    const codes = res.data?.backupCodes ?? [];
    if (codes.length) {
      MessagePlugin.success(`二步验证已启用，请保存备用码：${codes.join('、')}`);
    } else {
      MessagePlugin.success('二步验证已启用');
    }
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '启用失败');
  } finally {
    mfaActivating.value = false;
  }
}

function openMfaDisable() {
  mfaCode.value = '';
  mfaDisableVisible.value = true;
}

async function disableMfa() {
  if (!mfaCode.value) {
    MessagePlugin.warning('请输入验证码');
    return;
  }
  mfaDisabling.value = true;
  try {
    const res = await api.user.mfaDisable(mfaCode.value);
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '禁用失败');
      return;
    }
    mfaEnabled.value = false;
    mfaDisableVisible.value = false;
    mfaCode.value = '';
    MessagePlugin.success('二步验证已禁用');
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '禁用失败');
  } finally {
    mfaDisabling.value = false;
  }
}

async function unbind(record: Record<string, unknown>) {
  const provider = String(record.provider ?? '');
  if (!provider) return;
  try {
    const res = await api.user.unbind(provider);
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '解绑失败');
      return;
    }
    MessagePlugin.success('已解绑');
    await load();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '解绑失败');
  }
}

/** 绑定第三方平台：由 /Sso/Bind/{provider} 发起授权，回跳回安全设置页 */
function bind(provider: string) {
  if (!provider) return;
  const back = window.location.origin + '/account/security';
  window.location.href = `/Sso/Bind/${encodeURIComponent(provider)}?r=${encodeURIComponent(back)}`;
}

async function closeAccount() {
  if (!window.confirm('注销后账号将被禁用且数据不可恢复，确认继续？')) return;
  try {
    const res = await api.user.closeAccount();
    if (res.code !== 0) {
      MessagePlugin.error(res.message || '注销失败');
      return;
    }
    api.tokenManager.clearToken();
    MessagePlugin.success('账号已注销');
    await router.push('/login');
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '注销失败');
  }
}

onMounted(load);

onBeforeUnmount(() => {
  if (contactTimer) clearInterval(contactTimer);
});
</script>

<style scoped>
.security-page {
  padding: 0 16px 16px;
  max-width: 1000px;
  margin: 0 auto;
}
.security-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.security-alert {
  margin-bottom: 12px;
}
.verify-tag {
  margin-left: 8px;
}
.inline-form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.password-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}
.security-action {
  margin-top: 12px;
}
.security-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bind-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bind-row {
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 13px;
}
.bind-provider {
  font-weight: 600;
}
.bind-name,
.bind-time {
  color: var(--td-text-color-secondary);
}
.bind-platforms {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.bind-platform {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default, 3px);
  font-size: 13px;
}
.security-hint {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--td-text-color-placeholder);
  word-break: break-all;
}
.bind-label {
  color: var(--td-text-color-placeholder);
  font-size: 13px;
}
.danger-card {
  border-color: var(--td-error-color);
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
@media (max-width: 767px) {
  .password-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
