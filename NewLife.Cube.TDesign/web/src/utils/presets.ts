/**
 * 皮肤级页面呈现配置（preset）。
 *
 * 只在既有字段上改呈现（列宽/渲染器/隐藏），不改字段类型与提交语义：
 * - 用户/角色列表用 row-color 渲染启用状态，停用行灰底，一眼区分；
 * - 日志列表把级别渲染为标签，避免长文本把列挤爆；
 * - 时间字段统一右对齐窄列。
 *
 * 新增实体定制时在这里登记即可，`PageLogic` 会在加载 /meta 后自动应用。
 */
import { registerPagePreset } from '@newlifex/cube';

/** 注册全部内置呈现配置（main.ts 启动时调用一次） */
export function registerAppPresets(): void {
  registerPagePreset('/Admin/User', {
    list: {
      order: ['Id', 'Name', 'DisplayName', 'RoleName', 'Enable', 'Online', 'LastLogin', 'CreateTime'],
      patch: {
        Enable: { renderer: 'row-color', align: 'center', width: 90 },
        Online: { renderer: 'bool', align: 'center', width: 90 },
      },
    },
  });

  registerPagePreset('/Admin/Role', {
    list: {
      patch: {
        Enable: { renderer: 'row-color', align: 'center', width: 90 },
      },
    },
  });

  registerPagePreset('/Admin/Log', {
    list: {
      patch: {
        Level: { renderer: 'tag', width: 100, align: 'center' },
        CreateTime: { width: 170, align: 'center' },
      },
    },
  });

  registerPagePreset('/Admin/UserOnline', {
    list: {
      patch: {
        CreateTime: { width: 170, align: 'center' },
      },
    },
  });
}
