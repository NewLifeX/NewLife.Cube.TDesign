/**
 * 界面静态文案多语言。
 *
 * 服务端按 `Accept-Language` 下发菜单、实体与字段的本地化结果；本模块承担皮肤自身静态文案。
 * 词条以简体中文原文为键，英文缺省回退原文，保证新增文案不会空白。切换语言后整页刷新，
 * 静态文案与后端下发的菜单/字段同时切换到目标语言。
 */
import { ref } from 'vue';
import { DICT } from '@/i18n/dict';
import { applyHtmlLanguage, loadLanguage, saveLanguage } from '@/utils/language';

/** 当前界面语言；初始值来自本地偏好 */
export const locale = ref(loadLanguage() || 'zh-CN');

/** 是否简体中文（中文原样返回，避免词表与原文细微差异） */
function isChinese(language: string): boolean {
  return (language || '').toLowerCase().startsWith('zh');
}

/**
 * 翻译静态文案。
 *
 * @param text 简体中文原文
 * @param args 占位符参数（`{0}`、`{1}`…）
 * @returns 目标语言文案；未收录时返回原文
 */
export function translate(text: string, ...args: Array<string | number>): string {
  // 读取响应式语言，模板中的 $t 随语言切换重新渲染
  const language = locale.value;
  if (!text) return '';
  let template = isChinese(language) ? text : DICT[text] ?? text;
  if (!args.length) return template;
  template = template.replace(/\{(\d+)\}/g, (match, index: string) => {
    const value = args[Number(index)];
    return value === undefined ? match : String(value);
  });
  return template;
}

/**
 * 翻译角色名组合。角色来自后端数据，内置角色有词条，自定义角色原样返回。
 *
 * @param text 角色名，多个角色以 `/` 连接
 * @returns 目标语言文本
 */
export function translateRoles(text: string): string {
  return String(text || '')
    .split(/\s*\/\s*/)
    .map((role) => translate(role.trim()))
    .filter(Boolean)
    .join(' / ');
}

/**
 * 切换界面语言并同步 `<html lang/dir>`。
 *
 * @param language 语言代码；空串表示跟随浏览器
 * @returns 归一化后的语言代码
 */
export function setLocale(language?: string | null): string {
  const next = (language || '').trim() || 'zh-CN';
  locale.value = next;
  saveLanguage(language || '');
  applyHtmlLanguage(next);
  return next;
}

/**
 * 按站点配置的当前语言应用界面语言。
 *
 * 用户已显式选择语言时保留其偏好；未选择时跟随站点/租户下发的默认语言，
 * 只更新词表与 `<html lang/dir>`，不把站点默认值写成用户偏好。
 *
 * @param language 站点下发的当前语言
 */
export function applySiteLanguage(language?: string | null): void {
  const next = (language || '').trim();
  if (!next || loadLanguage()) return;
  if (next === locale.value) {
    applyHtmlLanguage(next);
    return;
  }
  locale.value = next;
  applyHtmlLanguage(next);
}

/**
 * 词条是否已收录（用于测试与诊断）。
 *
 * @param text 简体中文原文
 * @returns 是否已收录
 */
export function hasTranslation(text: string): boolean {
  return text in DICT;
}

/**
 * 词表条目数（用于测试与诊断）。
 *
 * @returns 条目数
 */
export function dictionarySize(): number {
  return Object.keys(DICT).length;
}
