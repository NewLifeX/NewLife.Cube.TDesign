import { describe, expect, it } from 'vitest';
import type { TabItem } from '@newlifex/cube';
import { clampTabMenuPosition, getTabMenuState } from '@/utils/tabMenu';

function tab(id: string, closable = true): TabItem {
  return { id, path: id, fullPath: id, title: id, closable };
}

const home = tab('/home', false);
const user = tab('/Admin/User');
const dept = tab('/Admin/Department');

describe('页签右键菜单可用状态', () => {
  it('固定首页不可关闭，但可关闭其他/全部', () => {
    expect(getTabMenuState([home, user, dept], '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('目标页签可关闭，且可关闭除自己外的其他标签', () => {
    expect(getTabMenuState([home, user, dept], '/Admin/User')).toEqual({
      refresh: true,
      close: true,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('只有固定首页时关闭其他/全部均置灰', () => {
    expect(getTabMenuState([home], '/home')).toEqual({
      refresh: true,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });

  it('只有一个可关闭标签时关闭其他置灰，关闭全部可用', () => {
    expect(getTabMenuState([home, user], '/Admin/User')).toEqual({
      refresh: true,
      close: true,
      closeOthers: false,
      closeAll: true,
    });
  });

  it('目标标签不存在时全部不可用', () => {
    expect(getTabMenuState([home, user], '/missing')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
    expect(getTabMenuState([], '')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });
});

describe('页签右键菜单视口定位', () => {
  it('鼠标位置在安全区域内时保持原样', () => {
    expect(clampTabMenuPosition(100, 120, 152, 160, 1440, 900)).toEqual({ left: 100, top: 120 });
  });

  it('左上越界时收拢到安全边距', () => {
    expect(clampTabMenuPosition(-20, 2, 152, 160, 1440, 900)).toEqual({ left: 8, top: 8 });
  });

  it('右下越界时收拢到视口内', () => {
    expect(clampTabMenuPosition(1430, 890, 152, 160, 1440, 900)).toEqual({ left: 1280, top: 732 });
  });

  it('视口小于菜单时不超过安全边距', () => {
    expect(clampTabMenuPosition(500, 500, 200, 200, 100, 100)).toEqual({ left: 8, top: 8 });
  });
});
