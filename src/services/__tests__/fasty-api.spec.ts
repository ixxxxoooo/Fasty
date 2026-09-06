// @author ixxxxoooo
//! fasty-api 权限相关单元测试（前端层）
import { describe, it, expect, beforeEach } from 'vitest';
import {
  PermissionDeniedError,
  setCurrentPluginId,
  getCurrentPluginId,
  clearPermissionCache,
} from '../fasty-api';

describe('fasty-api 权限上下文', () => {
  beforeEach(() => {
    setCurrentPluginId(null);
    clearPermissionCache();
  });

  it('默认无活跃插件', () => {
    expect(getCurrentPluginId()).toBeNull();
  });

  it('可设置与清除当前插件 ID', () => {
    setCurrentPluginId('stock-ticker');
    expect(getCurrentPluginId()).toBe('stock-ticker');
    setCurrentPluginId(null);
    expect(getCurrentPluginId()).toBeNull();
  });

  it('PermissionDeniedError 包含插件与权限信息', () => {
    const err = new PermissionDeniedError('hosts-switch', 'shell.execute');
    expect(err.name).toBe('PermissionDeniedError');
    expect(err.pluginId).toBe('hosts-switch');
    expect(err.permission).toBe('shell.execute');
    expect(err.message).toContain('hosts-switch');
    expect(err.message).toContain('shell.execute');
  });

  it('fasty 对象应包含 simulatePaste API', async () => {
    const { fasty } = await import('../fasty-api');
    expect(typeof fasty.simulatePaste).toBe('function');
  });
});
