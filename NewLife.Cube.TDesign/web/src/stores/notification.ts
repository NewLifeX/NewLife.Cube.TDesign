/**
 * 消息通知 Store。
 *
 * 未读数、最近消息、分页列表与实时连接统一在此维护：
 * 优先 `POST /Notify/StreamTicket` 取一次性票据后建 SSE；失败自动降级为 60 秒轮询，
 * 轮询与 SSE 都只走服务接口，访问令牌不进入 URL。
 */
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { isSuccessCode, resolveRequestUrl } from '@newlifex/cube';
import { api } from '@/api';

/** 通知列表项 */
export interface NotificationItem {
  id: number;
  bizId?: string;
  shared?: boolean;
  title?: string;
  content?: string;
  category?: string;
  level?: string;
  link?: string;
  read?: boolean;
  readTime?: string;
  readChannel?: string;
  handled?: boolean;
  handledBy?: number;
  handledTime?: string;
  createTime?: string;
}

/** 分页查询参数 */
export interface NotificationQuery {
  pageIndex?: number;
  pageSize?: number;
  category?: string;
  read?: boolean;
  key?: string;
  start?: string;
  end?: string;
}

/** 统一响应信封 */
interface ApiBody<T> {
  code?: number;
  message?: string;
  data?: T;
}

/** 分页响应 */
interface PageBody<T> {
  pageIndex: number;
  pageSize: number;
  totalCount: number;
  items: T[];
}

const POLL_INTERVAL = 60_000;
const RECONNECT_DELAY = 15_000;

/** 服务接口请求：返回 ApiResponse 信封 */
async function request<T>(config: { url: string; method?: string; params?: Record<string, unknown>; data?: unknown }): Promise<ApiBody<T>> {
  const res = await api.client.request<ApiBody<T>>({ ...config, method: (config.method ?? 'GET') as never });
  return (res as unknown as { data: ApiBody<T> }).data ?? (res as unknown as ApiBody<T>);
}

export const useNotificationStore = defineStore('notification', () => {
  const unread = ref(0);
  const recent = ref<NotificationItem[]>([]);
  const list = ref<NotificationItem[]>([]);
  const total = ref(0);
  const pageIndex = ref(1);
  const pageSize = ref(20);
  const loading = ref(false);
  const realtime = ref(false);
  const started = ref(false);
  const lastId = ref(0);
  const preferences = ref<Array<{ category: string; channels: string[] }>>([]);

  let source: EventSource | null = null;
  let pollTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let reconnectCount = 0;

  const hasUnread = computed(() => unread.value > 0);
  const unreadText = computed(() => (unread.value > 99 ? '99+' : String(unread.value)));

  function buildStreamUrl(ticket: string): string {
    return resolveRequestUrl('', `/Notify/Stream?ticket=${encodeURIComponent(ticket)}&lastId=${lastId.value}`);
  }

  async function refreshUnread(): Promise<void> {
    try {
      const res = await request<{ count: number }>({ url: '/Notify/Count' });
      if (isSuccessCode(res.code)) unread.value = Number(res.data?.count ?? 0) || 0;
    } catch {
      /* 轮询失败不打断页面 */
    }
  }

  async function loadRecent(size = 8): Promise<void> {
    try {
      const res = await request<NotificationItem[]>({ url: '/Notify/Recent', params: { size } });
      if (isSuccessCode(res.code)) recent.value = res.data ?? [];
    } catch {
      /* 静默降级 */
    }
  }

  async function loadList(query: NotificationQuery = {}): Promise<void> {
    loading.value = true;
    try {
      const params = {
        pageIndex: query.pageIndex ?? pageIndex.value,
        pageSize: query.pageSize ?? pageSize.value,
        category: query.category || undefined,
        read: query.read,
        key: query.key || undefined,
        start: query.start || undefined,
        end: query.end || undefined,
      };
      const res = await request<PageBody<NotificationItem>>({ url: '/Notify/List', params });
      if (isSuccessCode(res.code) && res.data) {
        list.value = res.data.items ?? [];
        total.value = Number(res.data.totalCount ?? 0) || 0;
        pageIndex.value = Number(res.data.pageIndex ?? params.pageIndex) || 1;
        pageSize.value = Number(res.data.pageSize ?? params.pageSize) || 20;
      }
    } finally {
      loading.value = false;
    }
  }

  async function initLastId(): Promise<void> {
    try {
      const res = await request<PageBody<NotificationItem>>({ url: '/Notify/List', params: { pageIndex: 1, pageSize: 1 } });
      lastId.value = Number(res.data?.items?.[0]?.id ?? 0) || 0;
    } catch {
      lastId.value = 0;
    }
  }

  function notifyDesktop(item: NotificationItem): void {
    const level = (item.level || 'Info').toLowerCase();
    if (!['warning', 'error', 'urgent'].includes(level)) return;
    if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
      const notice = new window.Notification(item.title || '新消息', {
        body: item.content || '',
        tag: item.bizId || String(item.id),
        requireInteraction: level === 'urgent',
      });
      notice.onclick = () => {
        window.focus();
        if (item.link) window.location.assign(item.link);
      };
      return;
    }
    MessagePlugin.info({ content: `${item.title || '新消息'}：${item.content || ''}`, duration: 6000 });
  }

  function onEvent(event: MessageEvent): void {
    try {
      const item = JSON.parse(event.data) as NotificationItem;
      if (!item?.id) return;
      lastId.value = Math.max(lastId.value, Number(item.id) || 0);
      if (!item.read) {
        unread.value += 1;
        recent.value = [item, ...recent.value.filter((row) => row.id !== item.id)].slice(0, 8);
      }
      notifyDesktop(item);
    } catch {
      /* 忽略格式异常，保持连接 */
    }
  }

  function onCount(event: MessageEvent): void {
    try {
      const payload = JSON.parse(event.data) as { count?: number };
      if (typeof payload.count !== 'number' || payload.count === unread.value) return;
      unread.value = payload.count;
      void loadRecent();
    } catch {
      /* ignore */
    }
  }

  function closeSource(): void {
    if (source) {
      source.removeEventListener('notification', onEvent as EventListener);
      source.removeEventListener('count', onCount as EventListener);
      source.close();
      source = null;
    }
    realtime.value = false;
  }

  async function connect(): Promise<void> {
    closeSource();
    try {
      const res = await request<{ ticket: string }>({ url: '/Notify/StreamTicket', method: 'POST' });
      const ticket = res.data?.ticket;
      if (!isSuccessCode(res.code) || !ticket) throw new Error('ticket unavailable');

      source = new EventSource(buildStreamUrl(ticket), { withCredentials: true });
      source.addEventListener('notification', onEvent as EventListener);
      source.addEventListener('count', onCount as EventListener);
      source.onopen = () => {
        realtime.value = true;
        reconnectCount = 0;
        stopPolling();
      };
      source.onerror = () => {
        closeSource();
        startPolling();
        scheduleReconnect();
      };
    } catch {
      realtime.value = false;
      startPolling();
      scheduleReconnect();
    }
  }

  function scheduleReconnect(): void {
    if (reconnectTimer != null) return;
    reconnectCount += 1;
    const delay = reconnectCount <= 3 ? RECONNECT_DELAY : POLL_INTERVAL;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      if (started.value && document.visibilityState !== 'hidden') void connect();
    }, delay);
  }

  function startPolling(): void {
    if (pollTimer != null) return;
    pollTimer = window.setInterval(() => {
      void refreshUnread();
      void loadRecent();
    }, POLL_INTERVAL);
  }

  function stopPolling(): void {
    if (pollTimer != null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function onVisible(): void {
    if (document.visibilityState !== 'visible') return;
    void refreshUnread();
    void loadRecent();
    if (!source) void connect();
  }

  async function start(): Promise<void> {
    if (started.value) return;
    started.value = true;
    await Promise.all([refreshUnread(), loadRecent()]);
    await initLastId();
    document.addEventListener('visibilitychange', onVisible);
    void connect();
  }

  function stop(): void {
    started.value = false;
    closeSource();
    stopPolling();
    if (reconnectTimer != null) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    document.removeEventListener('visibilitychange', onVisible);
  }

  async function markRead(item: NotificationItem, readChannel = 'InApp'): Promise<void> {
    if (!item.bizId && !item.id) return;
    await request({ url: '/Notify/Read', method: 'POST', data: { bizId: item.bizId, id: item.id, channel: readChannel } });
    const apply = (target: NotificationItem) => {
      if ((item.bizId && target.bizId === item.bizId) || target.id === item.id) {
        target.read = true;
        target.readChannel = readChannel;
      }
    };
    recent.value.forEach(apply);
    list.value.forEach(apply);
    void refreshUnread();
  }

  async function markAllRead(): Promise<number> {
    const res = await request<{ count: number }>({ url: '/Notify/ReadAll', method: 'POST' });
    const count = Number(res.data?.count ?? 0) || 0;
    recent.value = recent.value.filter((item) => item.shared);
    list.value.forEach((item) => {
      if (!item.shared) item.read = true;
    });
    void refreshUnread();
    return count;
  }

  async function handle(item: NotificationItem, result = ''): Promise<void> {
    await request({ url: '/Notify/Handle', method: 'POST', data: { bizId: item.bizId, result } });
    recent.value = recent.value.filter((row) => row.bizId !== item.bizId);
    list.value.forEach((row) => {
      if (row.bizId === item.bizId) row.handled = true;
    });
    void refreshUnread();
  }

  async function remove(item: NotificationItem): Promise<void> {
    await request({ url: '/Notify/Delete', method: 'POST', data: { id: item.id } });
    recent.value = recent.value.filter((row) => row.id !== item.id);
    list.value = list.value.filter((row) => row.id !== item.id);
    total.value = Math.max(0, total.value - 1);
    void refreshUnread();
  }

  async function loadPreferences(): Promise<void> {
    const res = await request<unknown>({ url: '/Notify/Preferences' });
    if (!isSuccessCode(res.code)) {
      preferences.value = [];
      return;
    }
    const raw = res.data;
    const list: Array<{ category: string; channels: string[] }> = [];
    if (Array.isArray(raw)) {
      for (const item of raw as Array<Record<string, unknown>>) {
        const category = String(item.category ?? item.Category ?? '').trim();
        if (!category) continue;
        const channels = item.channels ?? item.Channels ?? '';
        list.push({ category, channels: Array.isArray(channels) ? channels.map(String) : String(channels).split(',').filter(Boolean) });
      }
    } else if (raw && typeof raw === 'object') {
      for (const [category, channels] of Object.entries(raw as Record<string, unknown>)) {
        list.push({
          category,
          channels: Array.isArray(channels) ? channels.map(String) : String(channels ?? '').split(',').filter(Boolean),
        });
      }
    }
    preferences.value = list;
  }

  async function savePreferences(category: string, channels: string[]): Promise<void> {
    await request({ url: '/Notify/SavePreferences', method: 'POST', data: { category, channels: channels.join(',') } });
  }

  async function registerDevice(token: string, platform = 'Web'): Promise<void> {
    await request({ url: '/Notify/RegisterDevice', method: 'POST', data: { token, platform } });
  }

  async function unregisterDevice(token: string): Promise<void> {
    await request({ url: '/Notify/UnregisterDevice', method: 'POST', data: { token } });
  }

  async function requestSystemPermission(): Promise<void> {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'default') return;
    try {
      await window.Notification.requestPermission();
    } catch {
      /* 用户拒绝不影响站内提示 */
    }
  }

  return {
    unread,
    unreadText,
    hasUnread,
    recent,
    list,
    total,
    pageIndex,
    pageSize,
    loading,
    realtime,
    preferences,
    start,
    stop,
    refreshUnread,
    loadRecent,
    loadList,
    markRead,
    markAllRead,
    handle,
    remove,
    loadPreferences,
    savePreferences,
    registerDevice,
    unregisterDevice,
    requestSystemPermission,
  };
});
