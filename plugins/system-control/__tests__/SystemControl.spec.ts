// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import { SYSTEM_CONTROL_COMMANDS } from '../constants';
import SystemControl from '../SystemControl.vue';

const mockInvoke = vi.fn().mockResolvedValue(undefined);

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvoke(...args),
}));

describe('systemControl.vue', () => {
  beforeEach(() => {
    mockInvoke.mockClear();
  });

  it('渲染管理页并同步索引', async () => {
    const pluginData: Record<string, unknown> = { disabledCommands: ['shutdown'] };
    const wrapper = mountWithI18n(SystemControl, {
      global: {
        provide: { pluginData },
      },
    });
    await flushPromises();

    expect(wrapper.find('.system-control').exists()).toBe(true);
    expect(wrapper.find('.group').exists()).toBe(true);
    expect(wrapper.findAll('.row')).toHaveLength(SYSTEM_CONTROL_COMMANDS.length);
    expect(mockInvoke).toHaveBeenCalledWith('sync_system_control_features');
    expect(pluginData.disabledCommands).toEqual(['shutdown']);
    wrapper.unmount();
  });

  it('切换开关会更新 disabledCommands', async () => {
    const pluginData: Record<string, unknown> = { disabledCommands: [] };
    const wrapper = mountWithI18n(SystemControl, {
      global: {
        provide: { pluginData },
      },
    });
    await flushPromises();

    const checkbox = wrapper.find('.switch input');
    await checkbox.setValue(false);
    await flushPromises();

    expect(Array.isArray(pluginData.disabledCommands)).toBe(true);
    expect((pluginData.disabledCommands as string[]).length).toBeGreaterThan(0);
    wrapper.unmount();
  });
});

describe('system-control constants', () => {
  it('命令列表包含 lock 与 ejectall', () => {
    const codes = SYSTEM_CONTROL_COMMANDS.map(c => c.code);
    expect(codes).toContain('lock');
    expect(codes).toContain('ejectall');
    expect(codes).not.toContain('open');
  });
});
