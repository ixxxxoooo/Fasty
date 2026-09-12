// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import { SYSTEM_CONTROL_COMMANDS } from '../constants';
import SystemControl from '../SystemControl.vue';

const { mockSync } = vi.hoisted(() => ({
  mockSync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    systemControl: {
      sync: (...args: unknown[]) => mockSync(...args),
      openAutomationSettings: vi.fn().mockResolvedValue(undefined),
    },
    executeMainHide: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('systemControl.vue', () => {
  beforeEach(() => {
    mockSync.mockClear();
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
    expect(mockSync).toHaveBeenCalled();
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

    const toggle = wrapper.find('input[type="checkbox"]');
    await toggle.setValue(false);
    await flushPromises();

    expect(pluginData.disabledCommands).toContain(SYSTEM_CONTROL_COMMANDS[0].code);
    wrapper.unmount();
  });
});
