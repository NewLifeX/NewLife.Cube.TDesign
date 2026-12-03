/**
 * AI 填表目标桥接。
 *
 * AiAssistant 收到后端 fill_form 工具结果后调用 {@link applyAiFillValues}，
 * 当前打开的表单（实体弹窗或配置页）通过 {@link registerAiFillTarget} 注册回调。
 * 后进先出：多层弹窗时只填充最上层表单。
 */

/** AI 填表目标：接收 fill_form 工具生成的字段值（键为字段名）；返回 false 表示当前页面无法接收 */
export type AiFillTarget = (values: Record<string, unknown>) => boolean | void;

/** 当前打开的表单（后进先出） */
const targets: AiFillTarget[] = [];

/**
 * 注册 AI 填表目标，返回注销函数。
 *
 * @param target 接收字段值的回调
 * @returns 注销函数（可重复调用）
 */
export function registerAiFillTarget(target: AiFillTarget): () => void {
  targets.push(target);
  return () => {
    const index = targets.indexOf(target);
    if (index >= 0) targets.splice(index, 1);
  };
}

/**
 * 把 AI 生成的字段值应用到当前最上层表单。
 *
 * @param values 字段名到值的映射
 * @returns 有表单接收时返回 true；没有打开的表单时返回 false
 */
export function applyAiFillValues(values: Record<string, unknown> | null | undefined): boolean {
  const target = targets[targets.length - 1];
  if (!target || !values || typeof values !== 'object') return false;

  return target(values) !== false;
}

/** 清空全部注册（测试或页面卸载兜底） */
export function clearAiFillTargets(): void {
  targets.length = 0;
}
