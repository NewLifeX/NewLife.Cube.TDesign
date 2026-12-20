<template>
  <div class="profile-page">
    <UserNav />
    <t-loading :loading="loading" size="small" style="width: 100%">
      <t-card :title="$t('个人资料')" class="profile-card">
        <template #actions>
          <t-space>
            <t-button variant="outline" :loading="exporting" data-testid="export-personal" @click="exportPersonal">
              <template #icon><download-icon /></template>
              {{ $t('导出个人数据') }}
            </t-button>
            <t-button variant="outline" @click="router.push('/home')">{{ $t('返回首页') }}</t-button>
            <t-button variant="outline" @click="router.push('/account/security')">{{ $t('安全设置') }}</t-button>
            <t-button theme="primary" :loading="saving" @click="save">{{ $t('保存') }}</t-button>
          </t-space>
        </template>

        <t-alert v-if="error" theme="error" :message="error" class="profile-alert" />

        <div class="summary">
          <t-descriptions :column="2" bordered size="small">
            <t-descriptions-item :label="$t('角色')">{{ $t(summary.roleName) || '-' }}</t-descriptions-item>
            <t-descriptions-item :label="$t('状态')">
              <t-tag size="small" :theme="summary.online ? 'success' : 'default'" variant="light">
                {{ $t(summary.online ? '在线' : '离线') }}
              </t-tag>
            </t-descriptions-item>
            <t-descriptions-item :label="$t('登录次数')">{{ summary.logins ?? '-' }}</t-descriptions-item>
            <t-descriptions-item :label="$t('上次登录')">{{ formatTime(summary.lastLogin) }}</t-descriptions-item>
            <t-descriptions-item :label="$t('上次 IP')">{{ summary.lastLoginIP || '-' }}</t-descriptions-item>
            <t-descriptions-item :label="$t('注册时间')">{{ formatTime(summary.registerTime) }}</t-descriptions-item>
          </t-descriptions>
        </div>

        <TenantSummary />

        <div class="avatar-block">
          <t-avatar size="72px" :image="form.avatar || undefined">
            {{ (form.displayName || form.name || 'U').charAt(0) }}
          </t-avatar>
          <div class="avatar-actions">
            <t-input v-model="form.avatar" :placeholder="$t('头像地址')" clearable style="width: 320px" />
            <t-button variant="outline" :loading="uploading" @click="chooseAvatar">{{ $t('上传头像') }}</t-button>
            <input ref="avatarInput" type="file" accept="image/*" class="hidden-input" @change="onAvatarFile" />
          </div>
        </div>

        <t-form :data="form" label-align="top">
          <div class="profile-grid">
            <t-form-item :label="$t('用户名')">
              <t-input :value="form.name" disabled />
            </t-form-item>
            <t-form-item :label="$t('角色')">
              <t-input :value="$t(form.roleName) || '-'" disabled />
            </t-form-item>
            <t-form-item :label="$t('昵称')">
              <t-input v-model="form.displayName" clearable />
            </t-form-item>
            <t-form-item :label="$t('性别')">
              <t-select v-model="form.sex">
                <t-option :value="0" :label="$t('未知')" />
                <t-option :value="1" :label="$t('男')" />
                <t-option :value="2" :label="$t('女')" />
              </t-select>
            </t-form-item>
            <t-form-item :label="$t('邮箱')">
              <t-input v-model="form.mail" :placeholder="$t('请输入邮箱')" clearable />
            </t-form-item>
            <t-form-item :label="$t('手机')">
              <t-input v-model="form.mobile" :placeholder="$t('请输入手机号')" clearable />
            </t-form-item>
            <t-form-item :label="$t('生日')">
              <t-date-picker v-model="form.birthday" style="width: 100%" clearable />
            </t-form-item>
            <t-form-item :label="$t('注册时间')">
              <t-input :value="form.registerTime || '-'" disabled />
            </t-form-item>
            <t-form-item :label="$t('备注')" class="wide">
              <t-textarea v-model="form.remark" :autosize="{ minRows: 2 }" />
            </t-form-item>
          </div>
        </t-form>
      </t-card>
    </t-loading>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { DownloadIcon } from 'tdesign-icons-vue-next';
import type { UserInfo } from '@newlifex/cube';
import { api } from '@/api';
import { useUserStore } from '@/stores/user';
import UserNav from '@/components/UserNav.vue';
import TenantSummary from '@/components/TenantSummary.vue';

const router = useRouter();
const userStore = useUserStore();
const loading = ref(false);
const saving = ref(false);
const uploading = ref(false);
const exporting = ref(false);
const error = ref('');
const avatarInput = ref<HTMLInputElement | null>(null);

const form = reactive({
  name: '',
  displayName: '',
  roleName: '',
  sex: 0,
  mail: '',
  mobile: '',
  birthday: '',
  avatar: '',
  remark: '',
  registerTime: '',
});

const summary = reactive({
  roleName: '',
  online: false,
  logins: 0,
  lastLogin: '',
  lastLoginIP: '',
  registerTime: '',
});

function formatTime(value?: string): string {
  if (!value || value.startsWith('0001')) return '-';
  return String(value).replace('T', ' ').slice(0, 19);
}

function applyUser(info: UserInfo | null | undefined) {
  if (!info) return;
  form.name = info.name ?? '';
  form.displayName = info.displayName ?? '';
  form.roleName = info.roleName ?? '';
  form.sex = Number(info.sex ?? 0) || 0;
  form.mail = info.mail ?? '';
  form.mobile = info.mobile ?? '';
  form.birthday = info.birthday && !info.birthday.startsWith('0001') ? String(info.birthday).slice(0, 10) : '';
  form.avatar = info.avatar ?? '';
  form.remark = info.remark ?? '';
  form.registerTime = info.registerTime && !info.registerTime.startsWith('0001') ? String(info.registerTime) : '';
  summary.roleName = info.roleName ?? '';
  summary.online = info.online === true;
  summary.logins = Number(info.logins ?? 0) || 0;
  summary.lastLogin = info.lastLogin ?? '';
  summary.lastLoginIP = info.lastLoginIP ?? '';
  summary.registerTime = info.registerTime ?? '';
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.user.profile();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '资料加载失败';
  } finally {
    loading.value = false;
  }
}

function chooseAvatar() {
  avatarInput.value?.click();
}

async function onAvatarFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  uploading.value = true;
  try {
    const res = await api.page.uploadFile('/Admin/User', file, { id: Number(userStore.userInfo?.id ?? 0), title: '头像' });
    const path = res.data?.filePath;
    if (path) {
      form.avatar = String(path);
      MessagePlugin.success($t('头像已上传，保存后生效'));
    } else {
      MessagePlugin.error(res.message || '上传失败');
    }
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '上传失败');
  } finally {
    uploading.value = false;
  }
}

async function save() {
  saving.value = true;
  error.value = '';
  try {
    const res = await api.user.updateProfile({
      id: Number(userStore.userInfo?.id ?? 0),
      displayName: form.displayName,
      sex: form.sex,
      mail: form.mail || null,
      mobile: form.mobile || null,
      birthday: form.birthday || null,
      avatar: form.avatar || null,
      remark: form.remark || null,
    });
    if (res.code !== 0) {
      error.value = res.message || '保存失败';
      return;
    }
    MessagePlugin.success($t('资料已保存'));
    await userStore.fetchUserInfo();
    applyUser(res.data);
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '保存失败';
  } finally {
    saving.value = false;
  }
}

/** 导出当前登录用户自己的数据：只请求本人入口，不带用户编号，不把令牌写进地址 */
async function exportPersonal() {
  exporting.value = true;
  try {
    const response = await api.client.request({
      url: '/Admin/User/ExportData',
      method: 'GET',
      responseType: 'blob',
    });
    const blob = response instanceof Blob ? response : ((response as unknown as { data?: Blob }).data ?? null);
    if (!blob || blob.size === 0) throw new Error($t('导出个人数据失败'));
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'personal-data.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
    MessagePlugin.success($t('个人数据已导出'));
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : $t('导出个人数据失败'));
  } finally {
    exporting.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.profile-page {
  padding: 0 16px 16px;
}
.profile-card {
  max-width: 960px;
  margin: 0 auto;
}
.profile-alert {
  margin-bottom: 12px;
}
.summary {
  margin-bottom: 16px;
}
.avatar-block {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.hidden-input {
  display: none;
}
.profile-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.profile-grid :deep(.wide) {
  grid-column: span 2;
}
@media (max-width: 767px) {
  .profile-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .profile-grid :deep(.wide) {
    grid-column: span 1;
  }
}
</style>
