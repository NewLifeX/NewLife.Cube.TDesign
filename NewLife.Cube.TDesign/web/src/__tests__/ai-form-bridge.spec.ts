import { afterEach, describe, expect, it } from 'vitest';
import { applyAiFillValues, clearAiFillTargets, registerAiFillTarget } from '@/utils/aiFormBridge';

describe('aiFormBridge', () => {
  afterEach(() => clearAiFillTargets());

  it('没有注册表单时返回 false', () => {
    expect(applyAiFillValues({ Name: 'test' })).toBe(false);
    expect(applyAiFillValues(null)).toBe(false);
  });

  it('把值交给最近注册的表单（后进先出）', () => {
    const first: Record<string, unknown>[] = [];
    const second: Record<string, unknown>[] = [];
    const offFirst = registerAiFillTarget((values) => {
      first.push(values);
    });
    registerAiFillTarget((values) => {
      second.push(values);
    });

    expect(applyAiFillValues({ Name: '上层' })).toBe(true);
    expect(first).toEqual([]);
    expect(second).toEqual([{ Name: '上层' }]);

    offFirst();
    offFirst();
    expect(applyAiFillValues({ Name: '仍在上层' })).toBe(true);
    expect(second).toHaveLength(2);
  });

  it('注销后回退到更早注册的表单', () => {
    const received: Record<string, unknown>[] = [];
    registerAiFillTarget((values) => {
      received.push(values);
    });
    const off = registerAiFillTarget(() => false);

    // 最上层表单拒绝接收 → 不显示“已预填”
    expect(applyAiFillValues({ Name: 'x' })).toBe(false);
    expect(received).toEqual([]);

    off();
    expect(applyAiFillValues({ Name: 'y' })).toBe(true);
    expect(received).toEqual([{ Name: 'y' }]);
  });
});
