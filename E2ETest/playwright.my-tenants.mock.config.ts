import { defineConfig } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseMockBaseUrl, rejectOutputArgs, requireAbsoluteDir } from './tests/mock-my-tenants/mock-env.mjs';

/**
 * “我的租户”与菜单搜索的隔离 mock 浏览器验证配置。
 *
 * 不启动后端、不跑登录 globalSetup：全局准备只在主进程内托管已构建的静态产物并探测就绪，
 * 全部接口由测试内的 page 路由拦截；测试里还会拦截并记录任何非基址 origin 的请求。
 *
 * - E2E_MOCK_BASE_URL（必填）：http://localhost:端口 或 http://127.0.0.1:端口 的纯 origin
 * - E2E_WEB_ROOT（必填）：已构建 wwwroot 的绝对路径
 * - 输出目录：不接受任何用户指定路径，配置在系统临时目录下 mkdtemp 一个全新目录；命令行出现 --output 一律报错。
 *   Playwright 的工作进程会重新加载本配置，各自再创建的临时目录会残留，这是可接受的（都在系统临时目录下、内容仅为失败产物）。
 *
 * 前提：基址端口上只有本测试启动的静态服务（回环端口不会被其他服务占用，也不会重定向到别处）。
 * 浏览器侧的 origin 拦截无法覆盖由重定向第二跳产生的请求，这里不再追求更多绕过防护，依赖该前提。
 */
const base = parseMockBaseUrl(process.env.E2E_MOCK_BASE_URL);
requireAbsoluteDir('E2E_WEB_ROOT');
rejectOutputArgs(process.argv);
const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-tdesign-'));

export default defineConfig({
  testDir: './tests/mock-my-tenants',
  testMatch: /.*\.spec\.ts/,
  outputDir,
  globalSetup: './tests/mock-my-tenants/global-setup.mjs',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: base.origin,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
});
