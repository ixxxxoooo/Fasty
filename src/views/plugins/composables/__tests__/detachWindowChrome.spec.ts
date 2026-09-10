// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { resolveDetachWindowChrome } from '../detachWindowChrome';

describe('resolveDetachWindowChrome', () => {
  it('便签：chrome=none + resizable/shadow → 保留系统阴影与缩放', () => {
    const resolved = resolveDetachWindowChrome({
      chrome: 'none',
      resizable: true,
      shadow: true,
      autoOpen: true,
    });
    expect(resolved.isShapeWindow).toBe(false);
    expect(resolved.hasShadow).toBe(true);
    expect(resolved.canResize).toBe(true);
    expect(resolved.radius).toBe(12);
  });

  it('桌宠：仅 chrome=none → 异形窗关闭系统阴影', () => {
    const resolved = resolveDetachWindowChrome({
      chrome: 'none',
      autoOpen: true,
    });
    expect(resolved.isShapeWindow).toBe(true);
    expect(resolved.hasShadow).toBe(false);
    expect(resolved.canResize).toBe(false);
  });

  it('rust 丢失 shadow/resizable 时 chrome=none 会被误判为异形窗（回归哨兵）', () => {
    // 模拟 get_plugins 反序列化丢字段后的残缺配置
    const resolved = resolveDetachWindowChrome({
      chrome: 'none',
      autoOpen: true,
      width: 320,
      height: 340,
    });
    expect(resolved.isShapeWindow).toBe(true);
    expect(resolved.hasShadow).toBe(false);
  });

  it('默认 chrome 保留阴影', () => {
    const resolved = resolveDetachWindowChrome({});
    expect(resolved.isShapeWindow).toBe(false);
    expect(resolved.hasShadow).toBe(true);
    expect(resolved.canResize).toBe(true);
  });
});
