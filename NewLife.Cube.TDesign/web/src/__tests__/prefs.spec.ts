import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DataField } from '@newlifex/cube';
import { applyColumnPrefs, buildColumnPrefs, clearColumnPrefs, loadColumnPrefs, saveColumnPrefs, visibleFields } from '@/utils/prefs';

const field = (name: string, visible?: boolean): DataField => ({ name, typeName: 'String', visible });

function installStorage() {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  vi.stubGlobal('window', { localStorage });
  return localStorage;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('列偏好持久化', () => {
  it('保存后可恢复', () => {
    installStorage();
    saveColumnPrefs('/School/Class', { hidden: ['Remark'], order: ['Name', 'Id'] });
    expect(loadColumnPrefs('/School/Class')).toEqual({ hidden: ['Remark'], order: ['Name', 'Id'] });
    clearColumnPrefs('/School/Class');
    expect(loadColumnPrefs('/School/Class')).toEqual({ hidden: [], order: [] });
  });

  it('非法 JSON 回退空偏好', () => {
    const storage = installStorage();
    storage.setItem('cube.tdesign.columns./X', '{bad');
    expect(loadColumnPrefs('/X')).toEqual({ hidden: [], order: [] });
  });
});

describe('applyColumnPrefs', () => {
  const fields = [field('Id'), field('Name'), field('Remark')];

  it('按 order 排序并应用隐藏（大小写不敏感）', () => {
    const result = applyColumnPrefs(fields, { hidden: ['remark'], order: ['name', 'id'] });
    expect(result.map((item) => item.name)).toEqual(['Name', 'Id', 'Remark']);
    expect(result.find((item) => item.name === 'Remark')?.visible).toBe(false);
  });

  it('未列出的字段保持原序追加', () => {
    const result = applyColumnPrefs(fields, { hidden: [], order: ['Remark'] });
    expect(result.map((item) => item.name)).toEqual(['Remark', 'Id', 'Name']);
  });

  it('默认不可见字段不被列偏好覆盖为可见', () => {
    const result = applyColumnPrefs([field('ParentId', false)], { hidden: [], order: [] });
    expect(result[0].visible).toBe(false);
  });

  it('buildColumnPrefs 生成当前顺序与隐藏集', () => {
    const prefs = buildColumnPrefs(applyColumnPrefs(fields, { hidden: ['Name'], order: [] }), ['name']);
    expect(prefs.order).toEqual(['Id', 'Name', 'Remark']);
    expect(prefs.hidden).toEqual(['Name']);
  });

  it('visibleFields 过滤隐藏列', () => {
    expect(visibleFields([field('A'), field('B', false)]).map((item) => item.name)).toEqual(['A']);
  });
});
