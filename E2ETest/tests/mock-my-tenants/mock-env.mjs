/**
 * “我的租户”隔离 mock 验证的环境校验，供 Playwright 配置、全局准备脚本与测试共用（纯 JS，node 可直接运行）。
 */
import path from 'node:path';

/**
 * 读取并校验 E2E_MOCK_BASE_URL：必须是纯 origin。
 *
 * 协议 http:，主机仅 localhost 或 127.0.0.1，显式端口（1-65535），pathname 为 '/'，无查询串、片段与凭据，
 * 且 `new URL(x).origin` 与“去掉末尾单个 / 的输入”完全相等（拒绝 /app/..、/./、// 等被 URL 归一化掩盖的写法）。
 *
 * @param {string | undefined} value 环境变量值
 * @returns {{ origin: string; hostname: string; port: number }} 规范化后的地址
 */
export function parseMockBaseUrl(value) {
  const text = value ?? '';
  if (!text) throw new Error('必须设置 E2E_MOCK_BASE_URL，例如 http://127.0.0.1:5187');

  let url;
  try {
    url = new URL(text);
  } catch {
    throw new Error(`E2E_MOCK_BASE_URL 不是有效地址：${text}`);
  }
  const port = Number(url.port);
  const invalid =
    url.protocol !== 'http:' ||
    (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') ||
    !url.port ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.origin !== text.replace(/\/$/, '');
  if (invalid) {
    throw new Error('E2E_MOCK_BASE_URL 必须是 http://localhost:端口 或 http://127.0.0.1:端口 的纯 origin（无路径、查询、片段、凭据）');
  }
  return { origin: url.origin, hostname: url.hostname, port };
}

/**
 * 读取必填的绝对目录环境变量。
 *
 * @param {string} name 环境变量名
 * @returns {string} 绝对路径
 */
export function requireAbsoluteDir(name) {
  const value = (process.env[name] ?? '').trim();
  if (!value) throw new Error(`必须设置 ${name}（绝对路径）`);
  if (!path.isAbsolute(value)) throw new Error(`${name} 必须是绝对路径：${value}`);
  return path.resolve(value);
}

/**
 * 拒绝命令行 --output：输出目录只能是配置自己创建的临时目录，不接受任何用户指定的输出路径。
 *
 * @param {string[]} argv process.argv
 */
export function rejectOutputArgs(argv) {
  for (const arg of argv.slice(2)) {
    if (arg === '--output' || arg.startsWith('--output=')) {
      throw new Error('该配置不接受命令行 --output：输出目录由配置在系统临时目录下自动创建');
    }
  }
}
