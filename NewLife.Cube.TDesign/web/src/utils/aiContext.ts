/**
 * AI 页面上下文：由 DynamicPage 等页面写入，AiAssistant 发送对话时读取。
 *
 * 列表页 / 表单弹窗 / 详情弹窗共用同一个路由，靠本上下文区分 page/mode/id 与当前查询条件。
 */
import { reactive } from 'vue';

/** AI 页面上下文 */
export interface AiPageContext {
  /** 页面类型：list / form / detail */
  page: 'list' | 'form' | 'detail';
  /** 表单模式：add / edit */
  mode: 'add' | 'edit';
  /** 记录编号 */
  id: number | string;
  /** 当前搜索条件（发送时编码为后端 _query） */
  query: Record<string, unknown>;
}

/** 当前页面上下文（响应式，AiAssistant 直接读取最新值） */
export const aiPageContext = reactive<AiPageContext>({
  page: 'list',
  mode: 'add',
  id: 0,
  query: {},
});

/**
 * 更新页面上下文。
 *
 * @param patch 需要更新的字段
 */
export function setAiPageContext(patch: Partial<AiPageContext>): void {
  Object.assign(aiPageContext, patch);
  if (patch.query) aiPageContext.query = { ...patch.query };
}

/** 重置为列表页默认上下文 */
export function resetAiPageContext(): void {
  aiPageContext.page = 'list';
  aiPageContext.mode = 'add';
  aiPageContext.id = 0;
  aiPageContext.query = {};
}
