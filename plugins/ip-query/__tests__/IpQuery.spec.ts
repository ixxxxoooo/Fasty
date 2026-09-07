import { invoke } from '@tauri-apps/api/core';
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
    httpRequest: vi.fn().mockResolvedValue({ status: 200, body: '{}' }),
  },
}));

describe('ipQuery.vue', () => {
  beforeEach(() => {
    (invoke as ReturnType<typeof vi.fn>).mockImplementation(async (cmd: string) => {
      if (cmd === 'get_local_ips')
        return [];
      return undefined;
    });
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
