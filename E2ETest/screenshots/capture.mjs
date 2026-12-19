/**
 * README 界面截图采集脚本（TDesign）
 *
 * 用法：
 *   1. 构建前端并启动 UserCenter 示例站（默认 http://localhost:7120）
 *   2. cd E2ETest && pnpm install && pnpm exec playwright install chromium
 *   3. node screenshots/capture.mjs
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/*.png（桌面 1728×900，移动端 390×844）
 *
 * 说明：薄宿主已移除演示实体，列表/表单改用真实的用户与字典参数实体；
 * 演示数据通过实体接口写入，主键由数据库分配高位值，截图完成后清理。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:7120';
const REPO_ROOT = path.resolve(process.cwd(), '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_KEY = 'cube.tdesign.lang';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };

// 演示账号用 demo. 前缀，避免与真实账号冲突；旧版本脚本按中文姓名写入的数据一并清理
const SEED_USERS = [
  { Name: 'demo.zhangming', Password: 'e2e12345', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'demo.lijing', Password: 'e2e12345', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'demo.wanghao', Password: 'e2e12345', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'demo.zhaoxue', Password: 'e2e12345', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
];
const SEED_NAMES = [...SEED_USERS.map((user) => user.Name), '张明', '李静', '王浩', '赵雪'];

const AI_ANSWER = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **4** 名用户，平均年龄 30.3 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 4 |',
    '| 平均年龄 | 30.3 |',
    '| 启用比例 | 100% |',
    '',
    '> 建议按角色与部门维度继续下钻，定位长期未登录账号。',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
    'The current list has **4** users, average age 30.3, all enabled.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 4 |',
    '| Average age | 30.3 |',
    '| Enabled | 100% |',
    '',
    '> Drill down by role and department to find long-inactive accounts.',
  ].join('\n'),
};

const log = (...args) => console.log('[shots]', ...args);

async function settle(page, ms = 600) {
  await page.waitForLoadState('load').catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, dir, name, clip) {
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(path.dirname(file))}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

async function login(page, lang = 'zh-CN') {
  const isZh = lang !== 'en-US' && !String(lang).toLowerCase().startsWith('en');
  const userPlaceholder = isZh ? '请输入用户名' : 'Enter username';
  const passPlaceholder = isZh ? '请输入密码' : 'Enter password';
  await page.goto('/login');
  await page.getByPlaceholder(userPlaceholder).waitFor();
  await settle(page, 800);
  await page.getByPlaceholder(userPlaceholder).fill('admin');
  await page.getByPlaceholder(passPlaceholder).fill('admin');
  await page.getByRole('button', { name: isZh ? '登录' : 'Sign in', exact: true }).click();
  await page.waitForURL('**/home', { timeout: 30000 });
  // 等“登录成功”提示消失、工作台图表完成首屏绘制
  await page.locator('.t-message').first().waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {});
  await settle(page, 1500);
}

/** 等监控曲线至少两个点，避免曲线空白 */
async function waitChart(page) {
  await page
    .waitForFunction(
      () => (document.querySelector('.line-cpu')?.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean).length >= 2,
      null,
      { timeout: 30000 },
    )
    .catch(() => {});
  await settle(page, 500);
}

/** 通过“列设置”隐藏指定列（按表头文字匹配，兼容中英文元数据） */
async function hideColumns(page, titles, lang = 'zh-CN') {
  const trigger = page.getByRole('button', { name: lang === 'en-US' ? 'Columns' : '列设置' });
  await trigger.click();
  const popup = page.locator('.column-setting').first();
  await popup.waitFor({ timeout: 10000 });
  for (const title of titles) {
    const row = popup.locator('.column-row').filter({ hasText: title }).first();
    if (!(await row.count())) continue;
    const checkbox = row.locator('.t-checkbox').first();
    const checked = await checkbox.evaluate((el) => el.classList.contains('t-is-checked')).catch(() => false);
    if (checked) await checkbox.click();
  }
  // t-popup 不响应 Escape，点触发器收起浮层
  await trigger.click();
  await popup.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  await page.mouse.click(900, 700);
  await page.waitForTimeout(300);
}

/** 通过实体接口准备干净的演示用户数据 */
async function seed(page) {
  await cleanupSeed(page);
  for (const user of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: user });
    if (!res.ok()) log(`seed failed: ${user.Name} HTTP ${res.status()}`);
  }
}

/** 删除演示用户（含旧版脚本写入的中文姓名数据） */
async function cleanupSeed(page) {
  const list = await page.request.get('/api/Admin/User?pageIndex=0&pageSize=200');
  if (!list.ok()) return;
  const json = await list.json();
  const data = json?.data;
  const rows = Array.isArray(data) ? data : (data?.rows ?? []);
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = row?.name ?? row?.Name;
    if (row?.id != null && SEED_NAMES.includes(name)) await page.request.delete(`/api/Admin/User/${row.id}`);
  }
}

/** 打开站点开关：AI 助手 */
async function enableAi(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return;
  const json = await res.json();
  if (json?.data && json.data.aiSwitch !== true) {
    json.data.aiSwitch = true;
    await page.request.put('/api/Admin/Cube', { data: json.data });
  }
}

/** 读取站点 AI 开关（截图后恢复用） */
async function readAiSwitch(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return null;
  const json = await res.json().catch(() => null);
  return typeof json?.data?.aiSwitch === 'boolean' ? json.data.aiSwitch : null;
}

/** 恢复站点 AI 开关；只改 aiSwitch，保留其它配置 */
async function restoreAi(page, original) {
  if (original === null || original === undefined) return;
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return;
  const json = await res.json().catch(() => null);
  if (json?.data && json.data.aiSwitch !== original) {
    json.data.aiSwitch = original;
    await page.request.put('/api/Admin/Cube', { data: json.data }).catch(() => {});
  }
}

async function mockAi(page, lang = 'zh-CN') {
  const answer = AI_ANSWER[lang] ?? AI_ANSWER['zh-CN'];
  await page.route('**/Ai/AiChat', async (route) => {
    const events = [
      { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
      { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":4}' },
      { type: 'content_delta', content: answer },
      { type: 'message_done' },
    ];
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
}

/** 在字典参数新增弹窗中填入演示内容（占位符随界面语言变化，中文/英文都尝试） */
async function fillParameterForm(page, dialog, lang) {
  const demo = lang === 'en-US'
    ? { category: 'Demo', longValue: 'A demo long text shown in the dictionary parameter form.' }
    : { category: '演示', longValue: '这是一段用于界面截图演示的字典参数长文本，展示多行输入控件。' };
  const fill = async (placeholders, value) => {
    for (const placeholder of placeholders) {
      const input = dialog.getByPlaceholder(placeholder);
      if (await input.count()) {
        await input.first().fill(value);
        return;
      }
    }
  };
  await fill(['请输入类别', '请输入Category'], demo.category);
  await fill(['请输入名称', '请输入Name'], 'DemoGreeting');
  await fill(['请输入数值', '请输入Value'], 'Hello Cube');
  await fill(['请输入长数值', '请输入Long Value'], demo.longValue);

  const kindItem = dialog.locator('.t-form__item').filter({ hasText: /种类|Kind/ }).first();
  const kindSelect = kindItem.locator('.t-select').first();
  if (await kindSelect.count()) {
    await kindSelect.click();
    await page.waitForTimeout(400);
    // 第一项即“普通 / Normal”
    const option = page.locator('.t-select-option:visible').first();
    if (await option.count()) await option.click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  const enable = dialog.locator('.t-switch').first();
  if (await enable.count()) await enable.click();
}

async function captureLanguage(browser, lang) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });
  const isZh = lang !== 'en-US' && !String(lang).toLowerCase().startsWith('en');

  const context = await browser.newContext({ baseURL: BASE, viewport: DESKTOP, locale: lang, deviceScaleFactor: 1 });
  await context.addInitScript(([key, value]) => {
    try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
  }, [LANG_KEY, lang]);
  const page = await context.newPage();
  const shots = [];

  try {
    // 登录页改为分栏布局，整屏截图才能体现左侧品牌区
    await page.goto('/login');
    await page.getByPlaceholder(isZh ? '请输入用户名' : 'Enter username').waitFor({ timeout: 30000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'login'));

    await login(page, lang);
    await waitChart(page);
    shots.push(await shot(page, dir, 'workbench'));

    await seed(page);
    await page.goto('/Admin/User');
    await page.locator('.t-table').first().waitFor({ timeout: 30000 });
    await settle(page, 900);
    // 隐藏次要列，让演示表格收进一屏
    await hideColumns(page, ['编号', 'Id', '头像', 'Avatar', '邮件', 'Mail', '手机', 'Mobile', '地区', 'Area', '角色组', 'Role Group', '部门', 'Department', '登录次数', 'Login Count', '在线时间', 'Online Time', '最后登录', 'Last Login'], lang);
    shots.push(await shot(page, dir, 'list'));

    // 表单：字典参数新增弹窗，字段少且覆盖开关、下拉、多行文本
    await page.goto('/Admin/Parameter');
    await page.locator('.t-table').first().waitFor({ timeout: 30000 });
    await settle(page, 700);
    await page.getByRole('button', { name: isZh ? '新增' : 'New' }).first().click();
    const dialog = page.locator('.t-dialog:visible').first();
    await dialog.waitFor({ timeout: 15000 });
    await fillParameterForm(page, dialog, lang);
    await page.mouse.move(0, 0);
    await settle(page, 700);
    shots.push(await shot(page, dir, 'form'));
    await dialog.getByRole('button', { name: isZh ? '取消' : 'Cancel' }).click().catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(400);

    await page.goto('/account/profile');
    await page.locator('.profile-card').waitFor({ timeout: 30000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'user-center'));

    // 管理员用户上下文：用户详情页顶部的 UserNav（资料详情 / 关联账号 / 令牌 / OAuth / 日志 / 通知）
    const meRes = await page.request.get('/Auth/Info');
    const me = (await meRes.json().catch(() => null))?.data ?? {};
    await page.goto(`/Admin/User/Detail?Id=${Number(me.id) || 1}`);
    await page.locator('[data-testid="user-nav"]').waitFor({ timeout: 30000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'user-nav'));

    await enableAi(page);
    await mockAi(page, lang);
    // 站点配置只在布局挂载时拉取，开启 AI 后整页刷新一次
    await page.goto('/home');
    await waitChart(page);
    await page.reload();
    await waitChart(page);
    await page.locator('.ai-fab').click({ timeout: 20000 });
    await page.locator('.ai-panel').waitFor();
    await page.locator('.ai-panel-footer textarea').fill(isZh ? '分析当前用户数据' : 'Analyze the current user data');
    await page.locator('.ai-panel-footer').getByTitle(isZh ? '发送' : 'Send').click();
    await page.locator('.ai-panel .ai-msg .ai-bubble').last().getByText(isZh ? '用户数据概览' : 'User overview').waitFor({ timeout: 15000 });
    await settle(page, 800);
    shots.push(await shot(page, dir, 'ai-assistant'));
    await page.locator('.ai-panel-header button').last().click();
    await page.waitForTimeout(300);

    await page.getByRole('button', { name: '切换到深色' }).click();
    await page.mouse.move(0, 0);
    await waitChart(page);
    shots.push(await shot(page, dir, 'dark'));
    await page.getByRole('button', { name: '切换到浅色' }).click().catch(() => {});
  } finally {
    await cleanupSeed(page).catch(() => {});
    await context.close();
  }

  const mobileContext = await browser.newContext({ baseURL: BASE, viewport: MOBILE, locale: lang, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await mobileContext.addInitScript(([key, value]) => {
    try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
  }, [LANG_KEY, lang]);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage, lang);
  await mobilePage.goto('/home');
  await settle(mobilePage, 900);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  let restoreContext = null;
  let restorePage = null;
  let aiOriginal = null;
  try {
    restoreContext = await browser.newContext({ baseURL: BASE });
    restorePage = await restoreContext.newPage();
    await login(restorePage);
    aiOriginal = await readAiSwitch(restorePage);
    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang)));
    }
  } finally {
    if (restorePage && aiOriginal !== null) await restoreAi(restorePage, aiOriginal);
    if (restoreContext) await restoreContext.close();
    await browser.close();
  }
  const total = all.reduce((sum, s) => sum + s.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})();
