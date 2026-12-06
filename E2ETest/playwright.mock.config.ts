import { defineConfig } from '@playwright/test';

/**
 * 隔离 mock 浏览器验证配置：不启动后端、不跑登录 globalSetup。
 * 测试内置静态服务器托管已构建的 web/wwwroot，并用 page.route 拦截全部接口。
 */
export default defineConfig({
  testDir: './tests/mock',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
});
