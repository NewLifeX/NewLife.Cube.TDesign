import { describe, expect, it } from 'vitest';
import { renderAiMarkdown } from '@/utils/aiMarkdown';

describe('renderAiMarkdown', () => {
  it('渲染标题、粗体、列表与代码块', () => {
    const html = renderAiMarkdown('# 分析结果\n\n当前共有 **2** 条记录。\n\n- 第一项\n\n```js\nconsole.log(1)\n```');
    expect(html).toContain('<h1>分析结果</h1>');
    expect(html).toContain('<strong>2</strong>');
    expect(html).toContain('<li>第一项</li>');
    expect(html).toContain('language-js');
    expect(html).toContain('console.log(1)');
  });

  it('空值返回空串', () => {
    expect(renderAiMarkdown('')).toBe('');
  });

  it('转义 raw HTML，避免脚本注入', () => {
    const html = renderAiMarkdown('<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
  });

  it('过滤 javascript: 链接', () => {
    const html = renderAiMarkdown('[危险](javascript:alert(1))');
    expect(html).not.toContain('href="javascript:');
  });

  it('保留 http 链接', () => {
    expect(renderAiMarkdown('[官网](https://newlifex.com)')).toContain('href="https://newlifex.com"');
  });
});
