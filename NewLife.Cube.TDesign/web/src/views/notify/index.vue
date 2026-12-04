<!--
  消息中心（F-02）：分类/已读/关键字筛选，查看详情、标记已读、全部已读、处理与删除。
  另含通知偏好矩阵与移动端设备登记/注销（F-04）。
-->
<template>
  <div class="notify-page">
    <div class="page-head">
      <div>
        <h2>{{ $t('消息中心') }}</h2>
        <p>{{ $t('站内信与外部渠道通知的收件箱。实时连接优先 SSE，失败自动降级为 60 秒轮询。') }}</p>
      </div>
      <t-space>
        <t-tag :theme="store.realtime ? 'success' : 'default'" variant="light">
          {{ store.realtime ? '实时已连接' : '轮询模式' }}
        </t-tag>
        <t-button variant="outline" :loading="loading" @click="reload">{{ $t('刷新') }}</t-button>
        <t-button theme="primary" variant="outline" :disabled="!store.hasUnread" @click="markAll">{{ $t('全部已读') }}</t-button>
      </t-space>
    </div>

    <t-alert v-if="error" theme="error" :message="error" class="page-alert" />
    <t-alert v-if="tip" theme="success" :message="tip" class="page-alert" />

    <t-tabs v-model="tab" @change="onTabChange">
      <t-tab-panel value="list" :label="$t('消息列表')">
        <t-card :bordered="true">
          <div class="filter-bar">
            <t-input v-model="query.key" :placeholder="$t('关键字')" clearable class="filter-input" @enter="loadList" />
            <t-select v-model="query.category" clearable :placeholder="$t('分类')" class="filter-select">
              <t-option v-for="category in categories" :key="category" :value="category" :label="category" />
            </t-select>
            <t-select v-model="query.read" clearable :placeholder="$t('已读状态')" class="filter-select">
              <t-option :value="true" :label="$t('已读')" />
              <t-option :value="false" :label="$t('未读')" />
            </t-select>
            <t-button theme="primary" :loading="loading" @click="loadList">{{ $t('查询') }}</t-button>
          </div>

          <div class="cube-table-scroll">
            <t-table
              :data="store.list"
              :columns="columns"
              :loading="loading"
              row-key="id"
              bordered
              :pagination="pagination"
              @page-change="onPageChange"
            >
            <template #read="{ row }">
              <t-tag size="small" :theme="row.read ? 'default' : 'primary'" variant="light">{{ row.read ? '已读' : '未读' }}</t-tag>
            </template>
            <template #level="{ row }">
              <t-tag v-if="row.level" size="small" variant="light" :theme="levelTheme(row.level)">{{ row.level }}</t-tag>
              <span v-else class="muted">-</span>
            </template>
            <template #operations="{ row }">
              <t-space size="4px">
                <t-link theme="primary" @click="openDetail(row)">{{ $t('查看') }}</t-link>
                <t-link v-if="!row.read" theme="primary" @click="markRead(row)">{{ $t('已读') }}</t-link>
                <t-link theme="primary" @click="openHandle(row)">{{ $t('处理') }}</t-link>
                <t-link theme="danger" @click="remove(row)">{{ $t('删除') }}</t-link>
              </t-space>
            </template>
            <template #empty><t-empty :description="$t('暂无消息')" /></template>
          </t-table>
          </div>
        </t-card>
      </t-tab-panel>

      <t-tab-panel value="preferences" :label="$t('通知偏好')">
        <t-card :bordered="true">
          <t-alert theme="info" :message="$t('按分类选择接收渠道；站内信 InApp 始终可用，外部渠道需管理员配置。')" class="page-alert" />
          <div class="pref-bar">
            <t-input v-model="newCategory" :placeholder="$t('新增分类，如 Task')" clearable class="filter-input" />
            <t-button variant="outline" @click="addCategory">{{ $t('添加分类') }}</t-button>
          </div>
          <div v-for="item in preferences" :key="item.category" class="pref-row">
            <span class="pref-name">{{ item.category }}</span>
            <t-checkbox-group v-model="item.channels" class="pref-channels">
              <t-checkbox v-for="channel in CHANNELS" :key="channel" :value="channel">{{ channel }}</t-checkbox>
            </t-checkbox-group>
            <t-button size="small" theme="primary" variant="outline" @click="savePreference(item)">{{ $t('保存') }}</t-button>
          </div>
          <t-empty v-if="!preferences.length" :description="$t('暂无偏好配置')" />
        </t-card>
      </t-tab-panel>

      <t-tab-panel value="devices" :label="$t('移动端设备')">
        <t-card :bordered="true">
          <t-alert theme="info" :message="$t('登记推送 token 后，AppPush 渠道可向该设备推送；注销后停止推送。')" class="page-alert" />
          <div class="device-form">
            <t-input v-model="deviceForm.token" :placeholder="$t('设备推送 token')" clearable class="device-input" />
            <t-select v-model="deviceForm.platform" class="filter-select">
              <t-option value="Web" label="Web" />
              <t-option value="Android" label="Android" />
              <t-option value="iOS" label="iOS" />
            </t-select>
            <t-button theme="primary" :loading="deviceSaving" @click="registerDevice">{{ $t('登记设备') }}</t-button>
          </div>
          <div class="cube-table-scroll">
            <t-table :data="devices" :columns="deviceColumns" row-key="token" bordered>
              <template #operations="{ row }">
                <t-link theme="danger" @click="unregisterDevice(row.token)">{{ $t('注销') }}</t-link>
              </template>
              <template #empty><t-empty :description="$t('暂无已登记设备')" /></template>
            </t-table>
          </div>
        </t-card>
      </t-tab-panel>
    </t-tabs>

    <!-- 详情 -->
    <t-dialog v-model:visible="detail.visible" :header="$t('消息详情')" width="560px" :footer="false">
      <t-descriptions :column="1" bordered size="small">
        <t-descriptions-item :label="$t('标题')">{{ detail.item?.title || '-' }}</t-descriptions-item>
        <t-descriptions-item :label="$t('分类')">{{ detail.item?.category || '-' }}</t-descriptions-item>
        <t-descriptions-item :label="$t('级别')">{{ detail.item?.level || '-' }}</t-descriptions-item>
        <t-descriptions-item :label="$t('时间')">{{ detail.item?.createTime || '-' }}</t-descriptions-item>
        <t-descriptions-item :label="$t('内容')">
          <div class="detail-content">{{ detail.item?.content || '-' }}</div>
        </t-descriptions-item>
      </t-descriptions>
      <div class="dialog-actions">
        <t-button v-if="detail.item?.link" theme="primary" @click="openLink(detail.item.link)">{{ $t('打开链接') }}</t-button>
        <t-button variant="outline" @click="detail.visible = false">{{ $t('关闭') }}</t-button>
      </div>
    </t-dialog>

    <!-- 处理 -->
    <t-dialog v-model:visible="handleDialog.visible" :header="$t('处理通知')" width="460px" :footer="false">
      <t-alert v-if="handleDialog.error" theme="error" :message="handleDialog.error" class="page-alert" />
      <p class="handle-title">{{ handleDialog.item?.title }}</p>
      <t-input v-model="handleDialog.result" :placeholder="$t('处理结果（可选）')" clearable />
      <div class="dialog-actions">
        <t-button variant="outline" @click="handleDialog.visible = false">{{ $t('取消') }}</t-button>
        <t-button theme="primary" :loading="handleDialog.saving" @click="submitHandle">{{ $t('提交处理') }}</t-button>
      </div>
    </t-dialog>
  </div>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, onMounted, reactive, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { useRouter } from 'vue-router';
import { useNotificationStore, type NotificationItem } from '@/stores/notification';

const CHANNELS = ['InApp', 'Mail', 'Sms', 'AppPush', 'Webhook', 'DingTalk', 'WeCom'];
const DEVICE_KEY = 'cube.tdesign.notify.devices';

const router = useRouter();
const store = useNotificationStore();
const tab = ref('list');
const loading = ref(false);
const error = ref('');
const tip = ref('');
const query = reactive({ key: '', category: '', read: undefined as boolean | undefined });
const pagination = reactive({ current: 1, pageSize: 20, total: 0, showJumper: true, showPageSize: true });

const categories = computed(() => {
  const set = new Set<string>();
  for (const item of store.list) if (item.category) set.add(item.category);
  for (const item of store.preferences) if (item.category) set.add(item.category);
  return Array.from(set);
});

const preferences = computed(() =>
  store.preferences.map((item) => ({ category: item.category, channels: [...item.channels] })),
);
const newCategory = ref('');

const columns = [
  { colKey: 'title', title: '标题', minWidth: 220 },
  { colKey: 'category', title: '分类', width: 110 },
  { colKey: 'level', title: '级别', width: 100, align: 'center' as const },
  { colKey: 'read', title: '状态', width: 90, align: 'center' as const },
  { colKey: 'createTime', title: '时间', width: 170, align: 'center' as const },
  { colKey: 'operations', title: '操作', width: 220, fixed: 'right' as const },
];

function levelTheme(level: string): 'primary' | 'success' | 'warning' | 'danger' | 'default' {
  const text = (level || '').toLowerCase();
  if (text === 'error' || text === 'urgent') return 'danger';
  if (text === 'warning') return 'warning';
  if (text === 'success') return 'success';
  return 'primary';
}

async function loadList() {
  loading.value = true;
  error.value = '';
  try {
    await store.loadList({
      pageIndex: pagination.current,
      pageSize: pagination.pageSize,
      key: query.key,
      category: query.category,
      read: query.read,
    });
    pagination.total = store.total;
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : '消息加载失败';
  } finally {
    loading.value = false;
  }
}

function onPageChange(pageInfo: { current: number; pageSize: number }) {
  pagination.current = pageInfo.current;
  pagination.pageSize = pageInfo.pageSize;
  void loadList();
}

async function markRead(item: NotificationItem) {
  try {
    await store.markRead(item);
    MessagePlugin.success($t('已标记为已读'));
    await loadList();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
  }
}

async function markAll() {
  try {
    const count = await store.markAllRead();
    tip.value = count ? `已读 ${count} 条` : '已全部读完';
    await loadList();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '操作失败');
  }
}

async function remove(item: NotificationItem) {
  if (!window.confirm(`确认删除消息「${item.title || item.id}」？`)) return;
  try {
    await store.remove(item);
    MessagePlugin.success($t('已删除'));
    await loadList();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '删除失败');
  }
}

const detail = reactive({ visible: false, item: null as NotificationItem | null });

async function openDetail(item: NotificationItem) {
  detail.visible = true;
  detail.item = item;
  if (!item.read) {
    try {
      await store.markRead(item);
      item.read = true;
    } catch {
      /* 已读失败不阻断查看 */
    }
  }
}

function openLink(link: string) {
  if (/^https?:/i.test(link)) window.location.assign(link);
  else void router.push(link);
}

const handleDialog = reactive({
  visible: false,
  item: null as NotificationItem | null,
  result: '',
  saving: false,
  error: '',
});

function openHandle(item: NotificationItem) {
  handleDialog.visible = true;
  handleDialog.item = item;
  handleDialog.result = '';
  handleDialog.error = '';
}

async function submitHandle() {
  if (!handleDialog.item) return;
  handleDialog.saving = true;
  handleDialog.error = '';
  try {
    await store.handle(handleDialog.item, handleDialog.result);
    handleDialog.visible = false;
    tip.value = '已提交处理结果';
    MessagePlugin.success(tip.value);
    await loadList();
  } catch (ex) {
    handleDialog.error = ex instanceof Error ? ex.message : '处理失败';
  } finally {
    handleDialog.saving = false;
  }
}

function addCategory() {
  const category = newCategory.value.trim();
  if (!category) return;
  if (!store.preferences.some((item) => item.category === category)) store.preferences.push({ category, channels: ['InApp'] });
  newCategory.value = '';
}

async function savePreference(item: { category: string; channels: string[] }) {
  try {
    await store.savePreferences(item.category, item.channels);
    MessagePlugin.success(`已保存 ${item.category} 的偏好`);
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '保存失败');
  }
}

// ── 移动端设备 ──
interface DeviceRow {
  token: string;
  platform: string;
  time: string;
}

const deviceForm = reactive({ token: '', platform: 'Web' });
const deviceSaving = ref(false);
const devices = ref<DeviceRow[]>(loadDevices());
const deviceColumns = [
  { colKey: 'token', title: '设备 token', minWidth: 260 },
  { colKey: 'platform', title: '平台', width: 110 },
  { colKey: 'time', title: '登记时间', width: 180 },
  { colKey: 'operations', title: '操作', width: 100, align: 'center' as const },
];

function loadDevices(): DeviceRow[] {
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    const list = raw ? (JSON.parse(raw) as DeviceRow[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveDevices() {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(devices.value));
  } catch {
    /* ignore */
  }
}

async function registerDevice() {
  const token = deviceForm.token.trim();
  if (!token) {
    MessagePlugin.warning($t('请输入设备 token'));
    return;
  }
  deviceSaving.value = true;
  try {
    await store.registerDevice(token, deviceForm.platform);
    if (!devices.value.some((item) => item.token === token)) {
      devices.value = [{ token, platform: deviceForm.platform, time: new Date().toLocaleString() }, ...devices.value];
      saveDevices();
    }
    deviceForm.token = '';
    MessagePlugin.success($t('设备已登记'));
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '登记失败');
  } finally {
    deviceSaving.value = false;
  }
}

async function unregisterDevice(token: string) {
  if (!window.confirm($t('确认注销该设备？注销后停止推送。'))) return;
  try {
    await store.unregisterDevice(token);
    devices.value = devices.value.filter((item) => item.token !== token);
    saveDevices();
    MessagePlugin.success($t('设备已注销'));
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '注销失败');
  }
}

function reload() {
  if (tab.value === 'list') void loadList();
  else if (tab.value === 'preferences') void loadPreferences();
}

async function loadPreferences() {
  try {
    await store.loadPreferences();
  } catch (ex) {
    MessagePlugin.error(ex instanceof Error ? ex.message : '偏好加载失败');
  }
}

function onTabChange(value: string) {
  tab.value = value;
  if (value === 'list') void loadList();
  else if (value === 'preferences') void loadPreferences();
}

onMounted(async () => {
  await store.start();
  await loadList();
  await loadPreferences();
});
</script>

<style scoped>
.notify-page {
  max-width: var(--cube-content-max);
  margin: 0 auto;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.page-head h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.page-head p {
  margin: 0;
  max-width: 760px;
  color: var(--td-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.page-alert {
  margin-bottom: 12px;
}
.filter-bar,
.pref-bar,
.device-form {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.filter-input {
  width: 220px;
}
.filter-select {
  width: 140px;
}
.device-input {
  width: 320px;
}
.muted {
  color: var(--td-text-color-placeholder);
}
.pref-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--td-component-stroke);
  flex-wrap: wrap;
}
.pref-name {
  width: 120px;
  font-weight: 600;
  font-size: 13px;
  padding-top: 4px;
}
.pref-channels {
  flex: 1;
  min-width: 260px;
}
.detail-content {
  white-space: pre-wrap;
  line-height: 1.6;
  word-break: break-word;
}
.handle-title {
  margin: 0 0 8px;
  font-weight: 600;
}
.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
