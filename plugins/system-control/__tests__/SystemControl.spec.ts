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

  it('默认为执行模式：展示已启用命令磁贴并同步索引', async () => {
    const pluginData: Record<string, unknown> = { disabledCommands: ['shutdown'] };
    const wrapper = mountWithI18n(SystemControl, { global: { provide: { pluginData } } });
    await flushPromises();

    expect(wrapper.find('.system-control').exists()).toBe(true);
    expect(wrapper.findAll('.cmd')).toHaveLength(SYSTEM_CONTROL_COMMANDS.length - 1);
    expect(mockSync).toHaveBeenCalled();
    expect(pluginData.disabledCommands).toEqual(['shutdown']);
    wrapper.unmount();
  });

  it('危险命令需二次确认后才执行，普通命令直接执行', async () => {
    const { fasty } = await import('@/services/fasty-api');
    const exec = vi.mocked(fasty.executeMainHide);
    exec.mockClear();
    const wrapper = mountWithI18n(SystemControl, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    await wrapper.find('.cmd:not(.danger)').trigger('click');
    expect(exec).toHaveBeenCalledTimes(1);

    exec.mockClear();
    await wrapper.find('.cmd.danger').trigger('click');
    expect(exec).not.toHaveBeenCalled();
    expect(wrapper.find('.sc-dialog').exists()).toBe(true);
    await wrapper.find('.sc-dialog .pl-btn.primary').trigger('click');
    expect(exec).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });

  it('管理模式下切换开关会更新 disabledCommands', async () => {
    const pluginData: Record<string, unknown> = { disabledCommands: [] };
    const wrapper = mountWithI18n(SystemControl, { global: { provide: { pluginData } } });
    await flushPromises();

    await wrapper.findAll('.pl-seg button')[1].trigger('click');
    await wrapper.find('.app-switch input').setValue(false);
    await flushPromises();

    expect(pluginData.disabledCommands).toContain(SYSTEM_CONTROL_COMMANDS[0].code);
    wrapper.unmount();
  });
});
