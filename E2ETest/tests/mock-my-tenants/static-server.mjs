/**
 * 只托管已构建 wwwroot 的静态服务，用于“我的租户”mock 验证；不含任何后端逻辑。
 * 接口全部由 Playwright 路由拦截，浏览器不会访问真实后端。
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/**
 * 启动静态服务。
 *
 * @param {{ hostname: string; port: number; webRoot: string }} options 监听地址与静态根目录
 * @returns {Promise<{ close: () => Promise<void> }>} 已开始监听的服务
 */
export function startStaticServer({ hostname, port, webRoot }) {
  if (!fs.existsSync(path.join(webRoot, 'index.html'))) throw new Error(`未找到构建产物：${path.join(webRoot, 'index.html')}`);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://mock.local');
    let filePath = path.join(webRoot, decodeURIComponent(url.pathname));
    if (!filePath.startsWith(webRoot)) {
      res.writeHead(403).end();
      return;
    }
    // 单页应用：未命中静态文件时回退 index.html
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) filePath = path.join(webRoot, 'index.html');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, hostname, () => {
      server.removeListener('error', reject);
      resolve({ close: () => new Promise((done) => server.close(() => done())) });
    });
  });
}
