<!--
  用户详情（管理员查看指定用户）。

  入口：/Admin/User/Detail?Id={id}、/Admin/User/Detail/{id}、/Admin/User/Edit?Id={id}；
  顶部 UserNav 负责在资料详情、关联账号、令牌、OAuth 日志、操作日志与通知记录之间切换。
  字段名与提示一律取 `/Admin/User/meta` 的 detail 定义，不在前端手写字段词表。
-->
<template>
  <div class="user-detail-page" data-testid="user-detail-page">
    <UserNav />

    <div class="page-head">
      <div>
        <div class="page-kicker">{{ $t('用户详情') }}</div>
        <h1 class="page-title">{{ title }}</h1>
        <p v-if="subtitle" class="page-subtitle">{{ subtitle }}</p>
      </div>
      <div class="page-actions">
        <t-button data-testid="user-detail-back" variant="outline" @click="goList">{{ $t('返回用户列表') }}</t-button>
      </div>
    </div>

    <t-loading :loading="loading" size="small" style="width: 100%">
      <div v-if="errorText" class="detail-card detail-error" data-testid="user-detail-error">
        <div class="error-title">{{ errorText }}</div>
        <div class="error-desc">{{ $t('请从用户列表重新进入，或稍后重试。') }}</div>
        <t-space>
          <t-button v-if="targetId" theme="primary" :loading="loading" @click="load">{{ $t('重试') }}</t-button>
          <t-button variant="outline" @click="goList">{{ $t('返回用户列表') }}</t-button>
        </t-space>
      </div>

      <template v-else-if="detail">
        <div class="detail-card detail-hero" data-testid="user-detail-hero">
          <div class="hero-identity">
            <span class="hero-avatar" aria-hidden="true">{{ Array.from(title)[0]?.toUpperCase() || '#' }}</span>
            <div class="hero-copy">
              <div class="hero-name-row">
                <h2 class="hero-name">{{ title }}</h2>
                <t-tag size="small" :theme="enabled ? 'success' : 'default'" variant="light">
                  {{ enabled ? $t('启用') : $t('停用') }}
                </t-tag>
                <t-tag size="small" :theme="online ? 'success' : 'default'" variant="light">
                  {{ online ? $t('在线') : $t('离线') }}
                </t-tag>
              </div>
              <p v-if="subtitle" class="hero-subtitle">{{ subtitle }}</p>
            </div>
          </div>
          <dl class="hero-stats">
            <div v-for="item in stats" :key="item.key" class="hero-stat">
              <dt>{{ $t(item.label) }}</dt>
              <dd :title="item.value">{{ item.value }}</dd>
            </div>
          </dl>
        </div>

        <div class="detail-card" data-testid="user-detail-basic">
          <div class="detail-card-title">{{ $t('资料详情') }}</div>
          <dl class="detail-grid">
            <div v-for="field in visibleFields" :key="field.name" class="detail-field">
              <dt>{{ $t(field.displayName || field.name || '') }}</dt>
              <dd :title="valueText(field)">{{ valueText(field) }}</dd>
            </div>
          </dl>
        </div>
      </template>
    </t-loading>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { DataField } from '@newlifex/cube';
import { api } from '@/api';
import UserNav from '@/components/UserNav.vue';
import { formatFieldValue, rawFieldValue } from '@/utils/format';
import { translate as $t } from '@/utils/i18n';
import { resolveTargetUserId } from '@/utils/userNav';

const route = useRoute();
const router = useRouter();

const targetId = computed(() =>
  resolveTargetUserId({
    path: route.path,
    query: route.query as Record<string, unknown>,
    params: route.params as Record<string, unknown>,
  }),
);

const loading = ref(false);
const errorText = ref('');
const detail = ref<Record<string, unknown> | null>(null);
const fields = ref<DataField[]>([]);
let loadSeq = 0;

/** 读取详情响应中的字段（后端返回 camelCase，字段元数据是 PascalCase）。 */
function readValue(name: string): unknown {
  const source = detail.value;
  if (!source) return undefined;
  const key = Object.keys(source).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? source[key] : undefined;
}

const title = computed(() => {
  const name = String(readValue('displayName') || readValue('name') || '').trim();
  return name || $t('用户 #{0}', targetId.value || '');
});

const subtitle = computed(() => {
  const account = String(readValue('name') || '').trim();
  const role = String(readValue('roleNames') || readValue('roleName') || '').trim();
  const department = String(readValue('departmentName') || '').trim();
  return [account ? `@${account}` : '', role, department].filter(Boolean).join(' · ');
});

const enabled = computed(() => readValue('enable') === true);
const online = computed(() => readValue('online') === true);

/** 头像地址不作为普通文本铺在字段表里；其余字段按 /meta 顺序展示。 */
const visibleFields = computed(() => fields.value.filter((field) => (field.name ?? '').toLowerCase() !== 'avatar'));

function valueText(field: DataField): string {
  return formatFieldValue(field, rawFieldValue(detail.value, field)) || '-';
}

const stats = computed(() => {
  const names = ['Logins', 'LastLogin', 'LastLoginIP', 'RegisterTime'];
  return names.map((name) => {
    const field = fields.value.find((item) => (item.name ?? '').toLowerCase() === name.toLowerCase());
    const value = field ? formatFieldValue(field, rawFieldValue(detail.value, field)) : '';
    return { key: name, label: field?.displayName || name, value: value || '-' };
  });
});

async function load() {
  const id = targetId.value;
  const seq = ++loadSeq;
  errorText.value = '';
  if (!id) {
    detail.value = null;
    fields.value = [];
    errorText.value = $t('缺少有效的用户编号');
    return;
  }

  loading.value = true;
  try {
    const [metaRes, detailRes] = await Promise.all([
      api.page.getPage('/Admin/User'),
      api.page.getDetail<Record<string, unknown>>('/Admin/User', id),
    ]);
    if (seq !== loadSeq) return;
    const meta = metaRes?.data;
    fields.value = (meta?.detail ?? meta?.fields?.form?.detail ?? []) as DataField[];
    detail.value = (detailRes?.data as Record<string, unknown> | undefined) ?? null;
    if (!detail.value) errorText.value = $t('用户不存在或无权查看');
  } catch {
    if (seq !== loadSeq) return;
    detail.value = null;
    errorText.value = $t('用户不存在或无权查看');
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

function goList() {
  void router.push('/Admin/User');
}

watch(targetId, () => void load());
onMounted(() => void load());
</script>

<style scoped>
.user-detail-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.page-kicker {
  margin-bottom: 4px;
  color: var(--td-brand-color);
  font-size: 11px;
  font-weight: 650;
  letter-spacing: 0.08em;
}

.page-title {
  margin: 0;
  font-size: var(--fs-page-title);
  font-weight: 600;
  line-height: 1.3;
  color: var(--td-text-color-primary);
}

.page-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.page-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-card {
  margin-bottom: 12px;
  padding: 16px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--cube-radius);
  background: var(--td-bg-color-container);
}

.detail-card-title {
  margin-bottom: 12px;
  font-size: var(--fs-card-title);
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.detail-error {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.error-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.error-desc {
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.hero-identity {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
}

.hero-avatar {
  display: inline-grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex: none;
  border-radius: var(--cube-radius);
  background: var(--td-brand-color-1);
  color: var(--td-brand-color);
  font-size: 20px;
  font-weight: 650;
}

.hero-copy {
  min-width: 0;
}

.hero-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.hero-name {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: var(--td-text-color-primary);
}

.hero-subtitle {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--td-text-color-secondary);
  word-break: break-word;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin: 16px 0 0;
}

.hero-stat {
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--td-component-border);
  border-radius: var(--td-radius-default);
  background: var(--td-bg-color-secondarycontainer);
}

.hero-stat dt {
  font-size: 11px;
  color: var(--td-text-color-secondary);
}

.hero-stat dd {
  margin: 3px 0 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  color: var(--td-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px 16px;
  margin: 0;
}

.detail-field {
  min-width: 0;
}

.detail-field dt {
  font-size: 11px;
  color: var(--td-text-color-secondary);
}

.detail-field dd {
  margin: 3px 0 0;
  overflow-wrap: anywhere;
  font-size: 13px;
  color: var(--td-text-color-primary);
}

@media (max-width: 900px) {
  .hero-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .detail-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
