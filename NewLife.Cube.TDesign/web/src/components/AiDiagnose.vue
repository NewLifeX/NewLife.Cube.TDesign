<!--
  AI 系统诊断（E-03）：管理员触发，GET /api/Admin/Index/AiDiagnose 的 SSE 流式报告。
  仅站点开启 AI（Site.features.ai.enabled）且当前账号为系统管理员时显示。
-->
<template>
  <t-card v-if="enabled" :title="$t('AI 系统诊断')" :bordered="true" class="ai-diagnose">
    <template #actions>
      <t-space>
        <t-button theme="primary" size="small" :loading="running" @click="start">{{ $t('开始诊断') }}</t-button>
        <t-button v-if="report" variant="outline" size="small" @click="download">{{ $t('下载报告') }}</t-button>
        <t-button v-if="report" variant="text" size="small" @click="clear">{{ $t('清空') }}</t-button>
      </t-space>
    </template>

    <t-alert v-if="error" theme="error" :message="error" class="diagnose-alert" />

    <div v-if="report || running" ref="output" class="diagnose-output">
      <pre v-if="report">{{ report }}</pre>
      <span v-if="running" class="cursor">▍</span>
    </div>
    <div v-else class="diagnose-empty">
      <t-icon name="info-circle" size="20px" />
      <span>{{ $t('点击「开始诊断」，AI 将汇总 CPU/内存/错误数等指标并输出健康报告') }}</span>
    </div>
  </t-card>
</template>

<script setup lang="ts">
import { translate as $t } from '@/utils/i18n';
import { computed, nextTick, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import { api } from '@/api';
import { useAppStore } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { parseAiTarget, parseSseChunk } from '@/utils/aiChat';
import { languageHeaders } from '@/utils/language';
import { tenantHeaders } from '@/utils/tenant';

const appStore = useAppStore();
const userStore = useUserStore();
const running = ref(false);
const report = ref('');
const error = ref('');
const output = ref<HTMLElement>();

const enabled = computed(
  () => appStore.siteConfig?.features?.ai?.enabled === true && !!(userStore.userInfo as { isSystemAdmin?: boolean } | null)?.isSystemAdmin,
);

function headers(): Record<string, string> {
  const result: Record<string, string> = { ...languageHeaders(), ...tenantHeaders(), Accept: 'text/event-stream' };
  const token = api.tokenManager.getToken();
  if (token) result.Authorization = `bearer ${token}`;
  return result;
}

async function scrollToBottom() {
  await nextTick();
  if (output.value) output.value.scrollTop = output.value.scrollHeight;
}

async function start() {
  if (running.value) return;
  running.value = true;
  error.value = '';
  report.value = '';
  try {
    const target = parseAiTarget('/Admin/Index');
    const response = await fetch(`/api/${target.area}/${target.controller}/AiDiagnose`, {
      method: 'GET',
      headers: headers(),
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      const body = await response.text();
      let message = 'AI 诊断失败';
      try {
        const data = body ? (JSON.parse(body) as { message?: string }) : null;
        if (data?.message) message = data.message;
      } catch {
        /* 非 JSON 时保留默认提示 */
      }
      error.value = message;
      return;
    }
    if (!response.body) {
      error.value = '浏览器不支持流式响应';
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const parsed = parseSseChunk(buffer, decoder.decode(value, { stream: true }));
      buffer = parsed.buffer;
      for (const event of parsed.events) {
        const type = String(event.type ?? '');
        if (type === 'text') {
          report.value += String(event.content ?? '');
          void scrollToBottom();
        } else if (type === 'error') {
          error.value = String(event.message ?? 'AI 诊断失败');
        }
      }
    }
    if (report.value) MessagePlugin.success($t('诊断完成'));
  } catch (ex) {
    error.value = ex instanceof Error ? ex.message : 'AI 诊断失败';
  } finally {
    running.value = false;
  }
}

function download() {
  if (!report.value) return;
  const blob = new Blob([report.value], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ai-diagnose-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function clear() {
  report.value = '';
  error.value = '';
}
</script>

<style scoped>
.ai-diagnose {
  margin-bottom: 16px;
}
.diagnose-alert {
  margin-bottom: 12px;
}
.diagnose-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px dashed var(--td-component-border, #e7e7e7);
  border-radius: var(--td-radius-default, 3px);
  color: var(--td-text-color-placeholder, #8a8f99);
  font-size: 12px;
}
.diagnose-output {
  max-height: 360px;
  overflow: auto;
  padding: 12px;
  border-radius: var(--td-radius-default, 3px);
  background: var(--td-bg-color-secondarycontainer);
  font-family: var(--font-mono, ui-monospace, Consolas, monospace);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.diagnose-output pre {
  margin: 0;
  font: inherit;
  white-space: pre-wrap;
}
.cursor {
  animation: blink 1s step-start infinite;
}
@keyframes blink {
  50% {
    opacity: 0;
  }
}
</style>
