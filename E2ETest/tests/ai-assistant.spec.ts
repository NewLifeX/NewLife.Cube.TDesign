import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { collectPageErrors } from './helpers';

let ctx: APIRequestContext;
let originalAiSwitch = false;

/** 确保演示库开启 AISwitch；结束时恢复原值，避免污染其他用例 */
test.beforeAll(async ({ playwright, baseURL }) => {
  ctx = await playwright.request.newContext({ baseURL, storageState: '.auth/admin.json' });
  const res = await ctx.get('/api/Admin/Cube');
  expect(res.ok()).toBeTruthy();
  const json = await res.json();
  originalAiSwitch = !!json.data?.aiSwitch;
  if (!originalAiSwitch) {
    json.data.aiSwitch = true;
    const put = await ctx.put('/api/Admin/Cube', { data: json.data });
    expect(put.ok(), `PUT /api/Admin/Cube HTTP ${put.status()}`).toBeTruthy();
  }
});

test.afterAll(async () => {
  try {
    const res = await ctx.get('/api/Admin/Cube');
    const json = await res.json();
    if (!!json.data?.aiSwitch !== originalAiSwitch) {
      json.data.aiSwitch = originalAiSwitch;
      await ctx.put('/api/Admin/Cube', { data: json.data });
    }
  } finally {
    await ctx.dispose();
  }
});

/** 打开 AI 助手面板（悬浮球依赖站点配置异步返回，首屏多请求并发时给足等待时间） */
async function openAiPanel(page: Page) {
  const fab = page.locator('.ai-fab');
  await expect(fab).toBeVisible({ timeout: 15000 });
  await fab.click();
  await expect(page.locator('.ai-panel')).toBeVisible();
}

/** 在面板输入并发送 */
async function sendMessage(page: Page, text: string) {
  await page.locator('.ai-panel-footer textarea').fill(text);
  await page.locator('.ai-panel-footer .t-button--theme-primary').click();
}

/** 最后一条助手气泡 */
function lastBubble(page: Page) {
  return page.locator('.ai-panel .ai-msg .ai-bubble').last();
}

test.describe('AI 助手', () => {
  test('AISwitch 开启时登录后显示悬浮球并可打开面板', async ({ page }) => {
    const errors = collectPageErrors(page);
    await page.goto('/');
    await openAiPanel(page);

    await expect(page.locator('.ai-welcome')).toContainText('魔方 AI 助手');
    await expect(page.locator('.ai-panel-footer textarea')).toBeVisible();
    expect(errors, errors.join('\n')).toEqual([]);
  });

  test('快捷指令按页面类型显示：列表页提供分析与诊断', async ({ page }) => {
    await page.goto('/School/Student');
    await openAiPanel(page);

    const quick = page.locator('.ai-quick .t-button');
    await expect(quick).toHaveCount(2);
    await expect(quick.nth(0)).toContainText('分析当前数据');
    await expect(quick.nth(1)).toContainText('系统诊断');
  });

  test('AI 回复按增量逐段渲染（流式输出）', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.fetch;
      window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.includes('/Ai/AiChat')) return original(input, init);

        const encoder = new TextEncoder();
        let controller!: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({
          start(c) {
            controller = c;
          },
        });
        const send = (content: string) =>
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: 'content_delta', content })}\n\n`));
        setTimeout(() => send('# 第一段\n\n正在分析'), 200);
        setTimeout(() => send('\n\n## 第二段\n\n分析完成'), 3000);
        setTimeout(() => controller.close(), 3400);

        return Promise.resolve(new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }));
      };
    });

    await page.goto('/');
    await openAiPanel(page);
    await sendMessage(page, '分析当前列表数据');

    const bubble = lastBubble(page);
    await expect(bubble).toContainText('第一段', { timeout: 6000 });
    await expect(bubble).not.toContainText('第二段');
    await expect(bubble).toContainText('第二段', { timeout: 10000 });
  });

  test('AI 回复 Markdown 渲染且不铺满全屏', async ({ page }) => {
    await page.route('**/Ai/AiChat', async (route) => {
      const markdown = '# 分析结果\n\n当前共有 **2** 条记录。\n\n```js\nconsole.log(1)\n```';
      const body = [
        { type: 'content_delta', content: markdown },
        { type: 'message_done' },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body });
    });

    await page.goto('/');
    await openAiPanel(page);
    await sendMessage(page, '分析当前列表数据');

    const bubble = lastBubble(page);
    await expect(bubble.locator('h1')).toHaveText('分析结果');
    await expect(bubble.locator('strong')).toHaveText('2');
    await expect(bubble.locator('pre code')).toContainText('console.log(1)');
    await expect(page.locator('.ai-panel')).not.toContainText('请确认 AI 服务已启用');

    const panelBox = await page.locator('.ai-panel').boundingBox();
    const bubbleBox = await bubble.boundingBox();
    expect(panelBox && bubbleBox).toBeTruthy();
    expect(bubbleBox!.x).toBeGreaterThanOrEqual(panelBox!.x);
    expect(bubbleBox!.width).toBeLessThanOrEqual(panelBox!.width + 1);
    const viewport = page.viewportSize()!;
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(viewport.width + 1);
  });

  test('fill_form 工具结果可回填表单（列表页自动打开新增弹窗）', async ({ page }) => {
    const name = `AI填表_${Date.now()}`;
    await page.route('**/Ai/AiChat', async (route) => {
      const result = JSON.stringify({ kind: 'fill_form', values: { Name: name, Age: 22 } });
      const body = [
        { type: 'tool_call_start', toolCallId: 't1', name: 'fill_form' },
        { type: 'tool_call_done', toolCallId: 't1', name: 'fill_form', result },
        { type: 'message_done' },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body });
    });

    await page.goto('/School/Student');
    await openAiPanel(page);
    await sendMessage(page, '帮我填写当前表单');

    const dialog = page.locator('.t-dialog:visible');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder('请输入名称')).toHaveValue(name);
    await expect(dialog.getByPlaceholder('请输入年龄')).toHaveValue('22');
    await expect(page.locator('.ai-panel .ai-tool-done')).toHaveCount(1);
    await dialog.getByRole('button', { name: '取消' }).click();
  });

  test('run_js 事件在页面执行并回传结果', async ({ page }) => {
    const posted: Array<{ checkpointId: string; result: string }> = [];
    await page.route('**/Ai/OperationResult', async (route) => {
      posted.push(JSON.parse(route.request().postData() || '{}'));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: 'ok' }),
      });
    });
    await page.route('**/Ai/AiChat', async (route) => {
      const body = [
        { type: 'run_js', checkpointId: 'cp1', script: 'return document.title' },
        { type: 'run_js', checkpointId: 'cp2', script: 'throw new Error("boom")' },
        { type: 'message_done' },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join('');
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body });
    });

    await page.goto('/');
    await openAiPanel(page);
    await sendMessage(page, '读取页面标题');

    await expect.poll(() => posted.length).toBe(2);
    const ok = JSON.parse(posted.find((item) => item.checkpointId === 'cp1')!.result);
    expect(ok.ok).toBe(true);
    expect(String(ok.value)).toContain('魔方');

    const failed = JSON.parse(posted.find((item) => item.checkpointId === 'cp2')!.result);
    expect(failed.ok).toBe(false);
    expect(String(failed.error)).toContain('boom');
  });

  test('AISwitch 关闭时不渲染悬浮球', async ({ page }) => {
    await page.route('**/Cube/Site*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, data: { name: '魔方', features: { ai: { enabled: false } } } }),
      });
    });

    await page.goto('/home');
    await expect(page.locator('.ai-fab')).toHaveCount(0);
  });
});

