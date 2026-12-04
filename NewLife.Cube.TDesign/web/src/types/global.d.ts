import 'vue';

declare module 'vue' {
  interface ComponentCustomProperties {
    /** 静态文案翻译（中文原文 → 当前语言） */
    $t: (text: string, ...args: Array<string | number>) => string;
  }
}
