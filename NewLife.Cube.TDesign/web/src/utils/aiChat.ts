/**
 * AI 助手通用工具：目标页面解析、会话号、查询条件编码、SSE 解析与 run_js 结果序列化。
 *
 * 协议与魔方 MVC `ai-assistant.js`、Cube.Vue `AiAssistant.vue` 保持一致：
 * POST /Ai/AiChat（携带 area/controller 目标页面）→ SSE 事件流；
 * run_js 结果回传 POST /Ai/OperationResult。
 */

/** SSE 事件（只声明前端关心的字段，其余事件类型按需忽略） */
export interface AiSseEvent {
  /** 事件类型：content_delta / tool_call_start / tool_call_done / tool_call_error / run_js / error 等 */
  type?: string;
  /** 增量文本 */
  content?: string;
  /** 工具调用编号 */
  toolCallId?: string;
  /** 工具名称 */
  name?: string;
  /** 错误消息 */
  message?: string;
  /** 工具结果（fill_form 为 JSON 字符串） */
  result?: string;
  /** 浏览器操作检查点编号 */
  checkpointId?: string;
  /** 浏览器操作脚本 */
  script?: string;
  /** 其它后端字段 */
  [key: string]: unknown;
}

/** 目标页面（区域 + 控制器） */
export interface AiTarget {
  area: string;
  controller: string;
}

/** AI 会话号在 sessionStorage 中的键前缀（按页面隔离） */
export const AI_SESSION_PREFIX = 'cube-ai-session:';

/**
 * 页面路径 → 目标页面区域与控制器。
 *
 * `/Admin/User` → area=Admin、controller=User；`/home` → area 为空、controller=home。
 * 只取路径，不含查询串与动作段，供后端全局 AiController 解析目标控制器能力。
 *
 * @param pathname 当前页面路径
 * @returns 区域与控制器名称
 */
export function parseAiTarget(pathname: string): AiTarget {
  const segments = (pathname || '').split('?')[0].split('/').filter(Boolean);
  const controller = segments.length ? segments[segments.length - 1] : '';
  const area = segments.length > 1 ? segments.slice(0, -1).join('/') : '';
  return { area, controller };
}

/**
 * 生成页面会话键。
 *
 * @param pathname 当前页面路径
 * @returns 会话存储键
 */
export function aiSessionKey(pathname: string): string {
  return AI_SESSION_PREFIX + (pathname || '/');
}

/**
 * 读取或创建当前页面的会话号。
 *
 * 会话号存放在 sessionStorage，按标签页 × 页面隔离：同页多轮共享历史，刷新/返回恢复，跨页面不串话。
 *
 * @param pathname 当前页面路径
 * @param storage 存储实现，默认 sessionStorage；无存储环境返回一次性会话号
 * @returns 会话号
 */
export function loadAiSessionId(pathname: string, storage?: Storage | null): string {
  const store = storage === undefined ? defaultSessionStorage() : storage;
  const key = aiSessionKey(pathname);
  let sid = '';
  try {
    sid = store?.getItem(key) ?? '';
  } catch {
    /* 隐私模式等读取失败时按无会话处理 */
  }
  if (!sid) {
    sid = 's' + Date.now() + Math.random().toString(16).substring(2, 8);
    try {
      store?.setItem(key, sid);
    } catch {
      /* 隐私模式等写入失败时仍返回一次性会话号 */
    }
  }
  return sid;
}

/** 安全获取默认 sessionStorage（沙箱 iframe 中访问可能抛异常） */
function defaultSessionStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * 清空当前页面的会话号并创建新会话。
 *
 * @param pathname 当前页面路径
 * @param storage 存储实现，默认 sessionStorage
 * @returns 新会话号
 */
export function resetAiSessionId(pathname: string, storage?: Storage | null): string {
  const store = storage === undefined ? defaultSessionStorage() : storage;
  try {
    store?.removeItem(aiSessionKey(pathname));
  } catch {
    /* ignore */
  }
  return loadAiSessionId(pathname, store);
}

/**
 * 查询参数 → 后端约定的 Base64 `_query`。
 *
 * 后端 `AiController.DecodePager` 对请求中的 query 做 Base64 解码后交给 `Pager.Parse`，
 * 因此这里生成标准 Base64（UTF-8），空条件返回空串。
 *
 * @param params 搜索表单参数
 * @returns Base64 查询串
 */
export function encodeAiQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== null && item !== undefined && item !== '') search.append(key, String(item));
      }
    } else {
      search.append(key, String(value));
    }
  }
  const text = search.toString();
  if (!text) return '';

  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * 逐块解析 SSE 文本缓冲。
 *
 * @param buffer 上次未消费完的缓冲
 * @param chunk 新到达的文本
 * @returns 新缓冲与本次解析出的事件
 */
export function parseSseChunk(buffer: string, chunk: string): { buffer: string; events: AiSseEvent[] } {
  const merged = (buffer || '') + (chunk || '');
  const lines = merged.split('\n');
  const rest = lines.pop() ?? '';
  const events: AiSseEvent[] = [];

  for (const line of lines) {
    const raw = line.trim();
    if (!raw.startsWith('data:')) continue;
    const payload = raw.substring(5).trim();
    if (!payload) continue;
    try {
      const json = JSON.parse(payload) as AiSseEvent;
      if (json) events.push(json);
    } catch {
      /* 非法 JSON 行直接忽略，避免打断流式对话 */
    }
  }

  return { buffer: rest, events };
}

/**
 * 序列化 run_js 脚本执行结果，处理循环引用、函数等无法 JSON 化的值。
 *
 * @param value 脚本返回值
 * @returns 可回传后端的字符串
 */
export function serializeAiResult(value: unknown): string {
  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'function') return '[Function]';
  if (typeof value === 'symbol' || typeof value === 'bigint') return String(value);
  if (typeof value === 'object') {
    try {
      const text = JSON.stringify(value);
      return text === undefined ? String(value) : text;
    } catch {
      return String(value);
    }
  }
  return JSON.stringify(value);
}
