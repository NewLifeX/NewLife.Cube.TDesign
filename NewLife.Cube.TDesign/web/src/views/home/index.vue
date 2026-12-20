<template>
  <div class="home-page">
    <t-loading :loading="loading && !view" size="small" style="width: 100%">
      <t-alert v-if="error && !view" theme="error" :message="`工作台加载失败：${error}`">
        <template #operation>
          <t-button size="small" variant="outline" @click="reload">{{ $t('重试') }}</t-button>
        </template>
      </t-alert>

      <template v-else>
        <div class="banner">
          <div>
            <h2 class="banner-title">{{ greetingText }}</h2>
            <p class="banner-sub">{{ today }}<span v-if="roleText"> · {{ roleText }}</span></p>
          </div>
          <t-space>
            <t-button v-if="!layoutEditing" variant="outline" @click="startLayoutEdit">{{ $t('编辑布局') }}</t-button>
            <template v-else>
              <t-button variant="outline" :loading="savingLayout" @click="saveLayoutChanges">{{ $t('保存') }}</t-button>
              <button
                type="button"
                class="t-button t-button--variant-outline t-button--theme-default t-button--shape-rectangle"
                @click="resetLayoutChanges"
              >
                <span class="t-button__text">{{ $t('重置') }}</span>
              </button>
              <t-button variant="text" @click="cancelLayoutEdit">{{ $t('完成') }}</t-button>
            </template>
            <t-button :loading="loading" variant="outline" @click="reload">{{ $t('刷新') }}</t-button>
          </t-space>
        </div>

        <t-alert v-if="error" class="banner-alert" theme="warning" :message="error" />
        <t-alert v-if="layoutTip" class="banner-alert" theme="info" :message="layoutTip" />

        <AiDiagnose />

        <div v-if="layoutEditing && hiddenWidgets.length" class="hidden-widgets">
          <div class="hidden-title">{{ $t('已隐藏的卡片') }}</div>
          <t-space>
            <t-tag v-for="widget in hiddenWidgets" :key="widget.name" class="hidden-tag" @click="restoreWidget(widget.name)">
              {{ widget.title }}{{ $t('（点击恢复）') }}
            </t-tag>
          </t-space>
        </div>

        <t-row v-if="view?.kpis.length" :gutter="[16, 16]" class="kpis">
          <t-col v-for="kpi in view.kpis" :key="kpi.name" :xs="12" :sm="8" :md="kpiCols">
            <t-card :class="['kpi', `kpi-${kpi.color}`]" :bordered="true" hover-shadow @click="openKpi(kpi.url)">
              <div class="kpi-top">
                <span class="kpi-label">{{ kpi.label }}</span>
                <span class="kpi-dot" />
              </div>
              <div class="kpi-value">{{ kpi.value }}</div>
              <div v-if="kpi.trend" class="kpi-trend">{{ kpi.trend }}</div>
            </t-card>
          </t-col>
        </t-row>

        <t-row v-if="visibleWidgets.length" :gutter="[16, 16]" class="widgets">
          <t-col
            v-for="widget in visibleWidgets"
            :key="widget.name"
            :xs="12"
            :md="widget.cols"
            :draggable="layoutEditing"
            @dragstart="onDragStart(widget.name)"
            @dragover.prevent
            @drop="onDropOn(widget.name)"
          >
            <t-card :bordered="true" class="widget" :data-widget="widget.name">
              <template #title>
                <div class="widget-header">
                  <span>{{ widget.title }}</span>
                  <t-button v-if="layoutEditing" variant="text" size="small" @click="hideWidget(widget.name)">{{ $t('隐藏') }}</t-button>
                </div>
              </template>
              <!-- 监控曲线 -->
              <template v-if="widget.kind === 'monitor'">
                <div v-if="monitorPoints.length" class="monitor">
                  <svg :viewBox="`0 0 ${chart.width} ${chart.height}`" class="monitor-chart" preserveAspectRatio="none">
                    <polyline class="line-cpu" :points="chart.cpuPoints" />
                    <polyline class="line-mem" :points="chart.memPoints" />
                    <line v-for="(dot, index) in chartDots.cpu" :key="`cpu-${index}`" class="dot-cpu" :x1="dot.x" :y1="dot.y" :x2="dot.x" :y2="dot.y" />
                    <line v-for="(dot, index) in chartDots.mem" :key="`mem-${index}`" class="dot-mem" :x1="dot.x" :y1="dot.y" :x2="dot.x" :y2="dot.y" />
                  </svg>
                  <div class="monitor-legend">
                    <span class="legend-cpu">CPU {{ latestMonitor?.cpu ?? 0 }}%</span>
                    <span class="legend-mem">{{ $t('内存') }} {{ latestMonitor?.memory ?? 0 }}%</span>
                    <span v-if="latestMonitor?.memUsed != null && latestMonitor?.memTotal">
                      {{ latestMonitor.memUsed }} / {{ latestMonitor.memTotal }} MB
                    </span>
                  </div>
                </div>
                <t-empty v-else :description="$t('正在采集监控数据')" />
              </template>

              <!-- 个人信息 -->
              <template v-else-if="widget.kind === 'profile' && widget.profile">
                <div class="profile-head">
                  <t-avatar size="44px">{{ widget.profile.initial }}</t-avatar>
                  <div>
                    <div class="profile-name">{{ widget.profile.displayName }}</div>
                    <div class="profile-tags">
                      <t-tag size="small" :theme="widget.profile.online ? 'success' : 'default'" variant="light">
                        {{ $t(widget.profile.online ? '在线' : '离线') }}
                      </t-tag>
                      <t-tag v-for="role in widget.profile.roles" :key="role" size="small" variant="light">{{ $t(role) }}</t-tag>
                    </div>
                  </div>
                </div>
                <t-descriptions :column="2" size="small" bordered>
                  <t-descriptions-item v-for="(row, index) in widget.profile.rows" :key="row.key" :label="$t(profileLabels[index] || row.key)">
                    {{ row.text }}
                  </t-descriptions-item>
                </t-descriptions>
              </template>

              <!-- 快捷入口 -->
              <template v-else-if="widget.kind === 'quickLinks'">
                <div v-if="widget.links?.length" class="links">
                  <router-link v-for="link in widget.links" :key="link.url" :to="normalizeRouteUrl(link.url)" class="link">
                    {{ link.name }}
                  </router-link>
                </div>
                <t-empty v-else :description="$t('暂无快捷入口')" />
              </template>

              <!-- 登录与在线 -->
              <template v-else-if="widget.kind === 'loginLog'">
                <div class="loginlog">
                  <section>
                    <h4>{{ $t('最近登录') }}</h4>
                    <ul v-if="widget.logins?.length">
                      <li v-for="(item, index) in widget.logins" :key="`login-${index}`">
                        <span>{{ item.title }}</span>
                        <span class="muted">{{ item.subtitle }}</span>
                        <time>{{ item.time }}</time>
                      </li>
                    </ul>
                    <t-empty v-else :description="$t('暂无登录记录')" />
                  </section>
                  <section>
                    <h4>{{ $t('在线用户') }}</h4>
                    <ul v-if="widget.onlines?.length">
                      <li v-for="(item, index) in widget.onlines" :key="`online-${index}`">
                        <span>{{ item.title }}</span>
                        <span class="muted">{{ item.subtitle }}</span>
                        <time>{{ item.time }}</time>
                      </li>
                    </ul>
                    <t-empty v-else :description="$t('暂无在线用户')" />
                  </section>
                </div>
              </template>

              <!-- 键值卡 -->
              <t-descriptions v-else-if="widget.kind === 'kv' && widget.rows?.length" :column="1" size="small" bordered>
                <t-descriptions-item v-for="row in widget.rows" :key="row.key" :label="row.key">
                  <a v-if="row.link" :href="row.link.href" :target="row.link.external ? '_blank' : undefined" rel="noopener noreferrer">
                    {{ row.link.text }}
                  </a>
                  <span v-else>{{ row.text }}</span>
                </t-descriptions-item>
              </t-descriptions>

              <p v-else-if="widget.kind === 'text'" class="text">{{ widget.text }}</p>

              <t-empty v-else :description="$t('暂无数据')" />
            </t-card>
          </t-col>
        </t-row>

        <t-empty v-if="view && !view.hasContent" class="empty" :description="$t('暂无工作台数据')" />
      </template>
    </t-loading>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  appendMonitorPoint,
  buildMonitorChart,
  buildWorkbenchView,
  buildWidgetLayout,
  createWidgetLayoutLoader,
  createWorkbenchLoader,
  mergeWidgetsWithLayout,
  moveWidget,
  MONITOR_POLL_INTERVAL,
  type MonitorPoint,
  type WidgetLayoutMap,
  type WorkbenchData,
  type WorkbenchWidgetView,
} from '@newlifex/cube';
import { api } from '@/api';
import { translate, translateRoles } from '@/utils/i18n';
import { normalizeRouteUrl } from '@/utils/menu';
import AiDiagnose from '@/components/AiDiagnose.vue';

const router = useRouter();
const loader = createWorkbenchLoader(api);
const layoutLoader = createWidgetLayoutLoader(api);
const raw = ref<WorkbenchData | null>(null);
const loading = ref(false);
const error = ref('');
const monitorPoints = ref<MonitorPoint[]>([]);

// --- 卡片布局：拖动排序 / 隐藏 / 持久化 ---
const layout = ref<WidgetLayoutMap>({});
const visibleWidgets = ref<WorkbenchWidgetView[]>([]);
const hiddenWidgets = ref<WorkbenchWidgetView[]>([]);
const layoutEditing = ref(false);
const savingLayout = ref(false);
const draggingName = ref('');
const layoutTip = ref('');
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;

const profileLabels = ['登录次数', '最后登录', '登录地址', '注册时间'];

const view = computed(() => (raw.value ? buildWorkbenchView(raw.value) : null));
const latestMonitor = computed(() => monitorPoints.value[monitorPoints.value.length - 1] ?? null);
const chart = computed(() => buildMonitorChart(monitorPoints.value, 320, 160));
const chartDots = computed(() => {
  const parse = (points: string) =>
    (points || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((item) => {
        const [x, y] = item.split(',').map(Number);
        return { x, y };
      });
  return { cpu: parse(chart.value.cpuPoints), mem: parse(chart.value.memPoints) };
});
/** KPI 数量不是 4 的整数倍时按 3 列排，避免第二行只剩一两张卡片显得空（t-col 的 md 断点列数） */
const kpiCols = computed(() => {
  const count = view.value?.kpis.length ?? 0;
  return count > 4 && count % 4 !== 0 ? 4 : 3;
});

const today = computed(() =>
  new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }),
);
const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 12) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
});
const greetingText = computed(() => translate(`${greeting.value}，{0}`, view.value?.displayName || '-'));
const roleText = computed(() => (view.value?.roleText ? translateRoles(view.value.roleText) : ''));

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    const result = await loader.load();
    if (result.data) {
      raw.value = result.data;
      if (!layoutEditing.value) {
        layout.value = await layoutLoader.load();
        // 后端按布局把隐藏卡片放进 hiddenWidgets；合并后再按布局标记为可恢复，否则保存后无法恢复
        const data = result.data as WorkbenchData & { hiddenWidgets?: WorkbenchData['widgets'] };
        const widgets = [...(data.widgets ?? []), ...(data.hiddenWidgets ?? [])];
        applyLayout(buildWorkbenchView({ ...data, widgets }).widgets);
      }
    } else error.value = result.error || '工作台加载失败';
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : String(ex);
  } finally {
    loading.value = false;
  }
}

async function pollMonitor(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    monitorPoints.value = appendMonitorPoint(monitorPoints.value, await loader.pollMonitor());
  } catch {
    // 监控曲线属于增强信息，单次失败不打断工作台主流程
  } finally {
    polling = false;
  }
}

function startPolling(): void {
  if (timer) return;
  void pollMonitor();
  timer = setInterval(() => void pollMonitor(), MONITOR_POLL_INTERVAL);
}

function stopPolling(): void {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

async function reload(): Promise<void> {
  await load();
  if (view.value?.hasChartWidget) startPolling();
  else stopPolling();
}

// --- 卡片布局 ---
function applyLayout(widgets: WorkbenchWidgetView[]): void {
  const merged = mergeWidgetsWithLayout(widgets, layout.value);
  visibleWidgets.value = merged.visible;
  hiddenWidgets.value = merged.hidden;
}

function startLayoutEdit(): void {
  layoutEditing.value = true;
  layoutTip.value = '拖动卡片调整顺序，点击隐藏图标可隐藏卡片';
}

function cancelLayoutEdit(): void {
  layoutEditing.value = false;
  layoutTip.value = '';
  if (view.value) applyLayout(view.value.widgets);
}

function onDragStart(name: string): void {
  draggingName.value = name;
}

function onDropOn(target: string): void {
  if (!layoutEditing.value || !draggingName.value) return;
  visibleWidgets.value = moveWidget(visibleWidgets.value, draggingName.value, target);
  draggingName.value = '';
}

function hideWidget(name: string): void {
  const index = visibleWidgets.value.findIndex((item) => item.name === name);
  if (index < 0) return;
  const [widget] = visibleWidgets.value.splice(index, 1);
  hiddenWidgets.value.push(widget);
}

function restoreWidget(name: string): void {
  const index = hiddenWidgets.value.findIndex((item) => item.name === name);
  if (index < 0) return;
  const [widget] = hiddenWidgets.value.splice(index, 1);
  visibleWidgets.value.push(widget);
}

async function saveLayoutChanges(): Promise<void> {
  savingLayout.value = true;
  try {
    const map = buildWidgetLayout(visibleWidgets.value, hiddenWidgets.value);
    if (await layoutLoader.save(map)) {
      layout.value = map;
      layoutTip.value = '布局已保存';
    } else {
      layoutTip.value = '布局保存失败';
    }
  } finally {
    savingLayout.value = false;
  }
}

async function resetLayoutChanges(): Promise<void> {
  savingLayout.value = true;
  try {
    if (await layoutLoader.reset()) {
      layout.value = {};
      layoutTip.value = '布局已重置';
      if (view.value) applyLayout(view.value.widgets);
    } else {
      layoutTip.value = '布局重置失败';
    }
  } finally {
    savingLayout.value = false;
  }
}

function openKpi(url?: string): void {
  if (url) void router.push(url);
}

onMounted(async () => {
  await load();
  if (view.value?.hasChartWidget) startPolling();
});

onBeforeUnmount(stopPolling);
</script>

<style scoped>
.home-page {
  padding: 8px;
}

.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.banner-title {
  margin: 0;
  font-size: 22px;
}

.banner-sub {
  margin: 4px 0 0;
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.banner-alert {
  margin-bottom: 16px;
}

.kpis,
.widgets {
  margin-bottom: 16px;
}

.kpi {
  cursor: default;
  position: relative;
  overflow: hidden;
  height: 100%;
}

.kpi::after {
  content: '';
  position: absolute;
  inset-inline-end: -18px;
  inset-block-start: -18px;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  background: rgba(0, 82, 217, 0.08);
  pointer-events: none;
}

.kpi-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--td-brand-color, #0052d9);
  box-shadow: 0 0 0 4px rgba(0, 82, 217, 0.12);
}

.kpi-label {
  color: var(--td-text-color-secondary);
  font-size: 13px;
}

.kpi-value {
  margin-top: 10px;
  font-size: 28px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.kpi-trend {
  margin-top: 6px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.kpi-green .kpi-dot {
  background: var(--td-success-color, #2ba471);
  box-shadow: 0 0 0 4px rgba(43, 164, 113, 0.12);
}

.kpi-cyan .kpi-dot {
  background: #0594fa;
  box-shadow: 0 0 0 4px rgba(5, 148, 250, 0.12);
}

.kpi-orange .kpi-dot {
  background: var(--td-warning-color, #e37318);
  box-shadow: 0 0 0 4px rgba(227, 115, 24, 0.12);
}

.kpi-red .kpi-dot {
  background: var(--td-error-color, #d54941);
  box-shadow: 0 0 0 4px rgba(213, 73, 65, 0.12);
}

.kpi-purple .kpi-dot {
  background: #834ec2;
  box-shadow: 0 0 0 4px rgba(131, 78, 194, 0.12);
}

.kpi-grey .kpi-dot {
  background: var(--td-gray-color-7, #8d8d8d);
  box-shadow: 0 0 0 4px rgba(141, 141, 141, 0.12);
}

.monitor-chart {
  width: 100%;
  height: 160px;
}

.line-cpu,
.line-mem {
  fill: none;
  stroke-width: 2;
  vector-effect: non-scaling-stroke;
}

.dot-cpu,
.dot-mem {
  stroke-width: 5;
  stroke-linecap: round;
  vector-effect: non-scaling-stroke;
}

.dot-cpu {
  stroke: var(--td-brand-color, #0052d9);
}

.dot-mem {
  stroke: var(--td-success-color, #2ba471);
}

.line-cpu {
  stroke: var(--td-brand-color, #0052d9);
}

.line-mem {
  stroke: var(--td-success-color, #2ba471);
}

.monitor-legend {
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: var(--td-text-color-secondary);
}

.legend-cpu::before,
.legend-mem::before {
  content: '';
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  margin-right: 4px;
}

.legend-cpu::before {
  background: var(--td-brand-color, #0052d9);
}

.legend-mem::before {
  background: var(--td-success-color, #2ba471);
}

.profile-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.profile-name {
  font-weight: 600;
}

.profile-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.link {
  padding: 4px 10px;
  border: 1px solid var(--td-component-border);
  border-radius: 4px;
  font-size: 13px;
  text-decoration: none;
  color: var(--td-brand-color);
}

.loginlog {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
}

.loginlog h4 {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--td-text-color-secondary);
}

.loginlog ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.loginlog li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 0;
  font-size: 13px;
  border-bottom: 1px dashed var(--td-component-stroke);
}

.loginlog .muted {
  color: var(--td-text-color-secondary);
}

.text {
  margin: 0;
  font-size: 13px;
}

.empty {
  padding: 32px 0;
}

.hidden-widgets {
  margin-bottom: 16px;
}
.hidden-title {
  margin-bottom: 8px;
  color: var(--text-secondary, #666);
  font-size: 13px;
}
.hidden-tag {
  cursor: pointer;
}
.widget-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
</style>
