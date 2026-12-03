/**
 * AI 回复的 Markdown 渲染。
 *
 * 使用 marked（GFM + 单换行断行）；AI 输出中的 raw HTML 一律转义，代码块内容独立转义，
 * 并对链接/图片协议做白名单过滤，避免 XSS。
 */
import { marked, type MarkedOptions } from 'marked';

/** HTML 转义 */
function escapeHtml(text: string): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type MarkdownRenderer = NonNullable<MarkedOptions['renderer']>;

let markdownRenderer: MarkdownRenderer | null = null;

/**
 * 创建渲染器：基于完整 Renderer 实例覆盖方法。
 *
 * marked v18 的局部 renderer 对象缺少 heading/paragraph 等方法会直接抛错，
 * 必须从 `new marked.Renderer()` 出发覆盖。
 */
function getMarkdownRenderer(): MarkdownRenderer {
  if (markdownRenderer) return markdownRenderer;

  const renderer = new marked.Renderer() as unknown as MarkdownRenderer;
  // AI 输出中的 raw HTML 一律转义显示，防止 XSS
  renderer.html = (token) => escapeHtml(token.text);
  // 代码块：语言徽标 + 内容转义 + 深色样式；保留 language-xxx 供 Mermaid 后续替换
  renderer.code = (token) => {
    const lang = (token.lang || '').match(/^\S+/)?.[0] || '';
    const label = lang ? `<span class="ai-code-lang">${escapeHtml(lang)}</span>` : '';
    const body = String(token.text).replace(/\n+$/, '');
    return `<pre>${label}<code class="language-${escapeHtml(lang)}">${escapeHtml(body)}</code></pre>`;
  };

  return (markdownRenderer = renderer);
}

/**
 * 清理渲染结果中的危险协议与事件属性。
 *
 * raw HTML 已转义，这里只兜底 marked 生成的链接/图片地址：
 * 仅允许 http/https/mailto 与站内相对路径。
 *
 * @param html 渲染后的 HTML
 * @returns 安全 HTML
 */
function sanitizeLinks(html: string): string {
  return html.replace(/\s(href|src)\s*=\s*"([^"]*)"/gi, (match, attr: string, url: string) => {
    const value = url.trim();
    if (!value) return match;
    if (/^(https?:|mailto:|\/|#|\.)/i.test(value)) return match;
    return ` ${attr}="#"`;
  });
}

/**
 * 渲染 AI 回复 Markdown 为安全 HTML。
 *
 * 渲染异常时降级为转义纯文本，保证流式对话不因渲染器异常中断。
 *
 * @param text Markdown 文本
 * @returns HTML 字符串
 */
export function renderAiMarkdown(text: string): string {
  if (!text) return '';
  try {
    const html = marked.parse(text, {
      gfm: true,
      breaks: true,
      renderer: getMarkdownRenderer(),
    }) as string;
    return sanitizeLinks(html);
  } catch {
    return escapeHtml(text).replace(/\r?\n/g, '<br>');
  }
}
