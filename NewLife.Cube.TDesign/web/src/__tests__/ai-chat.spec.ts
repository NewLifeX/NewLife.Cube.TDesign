import { describe, expect, it } from 'vitest';
import {
  aiSessionKey,
  encodeAiQuery,
  loadAiSessionId,
  parseAiTarget,
  parseSseChunk,
  resetAiSessionId,
  serializeAiResult,
} from '@/utils/aiChat';

/** 内存 Storage 实现（node 环境无 sessionStorage） */
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

describe('parseAiTarget', () => {
  it('解析区域与控制器', () => {
    expect(parseAiTarget('/Admin/User')).toEqual({ area: 'Admin', controller: 'User' });
    expect(parseAiTarget('/School/Student')).toEqual({ area: 'School', controller: 'Student' });
  });

  it('单段路径没有区域', () => {
    expect(parseAiTarget('/home')).toEqual({ area: '', controller: 'home' });
    expect(parseAiTarget('/')).toEqual({ area: '', controller: '' });
  });

  it('忽略查询串', () => {
    expect(parseAiTarget('/Admin/User?pageIndex=1')).toEqual({ area: 'Admin', controller: 'User' });
  });
});

describe('会话号', () => {
  it('按页面隔离并复用 sessionStorage 中的会话号', () => {
    const storage = new MemoryStorage();
    const first = loadAiSessionId('/Admin/User', storage);
    const second = loadAiSessionId('/Admin/User', storage);
    const other = loadAiSessionId('/Admin/Role', storage);

    expect(first).toBe(second);
    expect(other).not.toBe(first);
    expect(storage.getItem(aiSessionKey('/Admin/User'))).toBe(first);
  });

  it('清空后生成新会话号', () => {
    const storage = new MemoryStorage();
    const first = loadAiSessionId('/Admin/User', storage);
    const next = resetAiSessionId('/Admin/User', storage);

    expect(next).not.toBe(first);
    expect(storage.getItem(aiSessionKey('/Admin/User'))).toBe(next);
  });
});

describe('encodeAiQuery', () => {
  it('空条件返回空串', () => {
    expect(encodeAiQuery({})).toBe('');
    expect(encodeAiQuery({ name: '', age: null, ids: [] })).toBe('');
  });

  it('生成后端可解码的 Base64（UTF-8）', () => {
    const encoded = encodeAiQuery({ Q: '张三', pageIndex: 2 });
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const text = new TextDecoder().decode(bytes);

    expect(text).toContain('Q=%E5%BC%A0%E4%B8%89');
    expect(text).toContain('pageIndex=2');
  });
});

describe('parseSseChunk', () => {
  it('按行解析 data: 事件并保留未完成缓冲', () => {
    const first = parseSseChunk('', 'data: {"type":"content_delta","content":"你"}\n\ndata: {"type":"tool');
    expect(first.events).toEqual([{ type: 'content_delta', content: '你' }]);
    expect(first.buffer).toContain('"type":"tool');

    const second = parseSseChunk(first.buffer, '_call_start","toolCallId":"t1","name":"get_data_context"}\n\n');
    expect(second.events[0]).toMatchObject({ type: 'tool_call_start', toolCallId: 't1', name: 'get_data_context' });
    expect(second.buffer).toBe('');
  });

  it('忽略非法 JSON 行', () => {
    const parsed = parseSseChunk('', 'data: not-json\n\ndata: {"type":"message_done"}\n\n');
    expect(parsed.events).toEqual([{ type: 'message_done' }]);
  });
});

describe('serializeAiResult', () => {
  it('序列化常见值并处理不可 JSON 化的值', () => {
    expect(serializeAiResult(undefined)).toBe('undefined');
    expect(serializeAiResult(null)).toBe('null');
    expect(serializeAiResult(() => 1)).toBe('[Function]');
    expect(serializeAiResult(12n)).toBe('12');
    expect(serializeAiResult({ a: 1 })).toBe('{"a":1}');
    expect(serializeAiResult('text')).toBe('"text"');
  });

  it('循环引用降级为字符串', () => {
    const value: Record<string, unknown> = {};
    value.self = value;
    expect(serializeAiResult(value)).toBe('[object Object]');
  });
});
