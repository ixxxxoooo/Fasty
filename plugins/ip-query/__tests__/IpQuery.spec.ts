import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import IpQuery from '../IpQuery.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    setSubInput: vi.fn().mockResolvedValue(() => {}),
    setSubInputValue: vi.fn(),
    removeSubInput: vi.fn(),
    clipboard: { write: vi.fn() },
    sysmon: {
      getLocalIps: vi.fn().mockResolvedValue(['127.0.0.1']),
      queryPublicIp: vi.fn().mockResolvedValue(null),
      queryIp: vi.fn().mockResolvedValue(null),
    },
  },
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

describe('ipQuery.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(IpQuery, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
