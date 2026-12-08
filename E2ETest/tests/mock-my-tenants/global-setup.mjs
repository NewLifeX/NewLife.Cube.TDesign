/**
 * 全局准备：在测试主进程内启动静态服务并做就绪探测（不启动任何后端）。
 *
 * 探测只用 Node http.get，不跟随重定向：任何非 200（含 3xx）都视为失败。
 */
import http from 'node:http';
import { parseMockBaseUrl, requireAbsoluteDir } from './mock-env.mjs';
import { startStaticServer } from './static-server.mjs';

/** GET 根路径并返回状态码与 content-type；不跟随重定向 */
function probe(origin) {
  return new Promise((resolve, reject) => {
    const request = http.get(`${origin}/`, (response) => {
      response.resume();
      resolve({ status: response.statusCode ?? 0, type: String(response.headers['content-type'] ?? '') });
    });
    request.setTimeout(10_000, () => request.destroy(new Error('就绪探测超时')));
    request.on('error', reject);
  });
}

export default async function globalSetup() {
  const base = parseMockBaseUrl(process.env.E2E_MOCK_BASE_URL);
  const webRoot = requireAbsoluteDir('E2E_WEB_ROOT');
  const server = await startStaticServer({ hostname: base.hostname, port: base.port, webRoot });

  try {
    const { status, type } = await probe(base.origin);
    if (status !== 200 || !type.startsWith('text/html')) {
      throw new Error(`静态服务就绪探测失败：HTTP ${status} ${type}（3xx 与非 HTML 一律视为失败）`);
    }
  } catch (error) {
    await server.close();
    throw error;
  }

  return async () => {
    await server.close();
  };
}
