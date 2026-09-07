import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import HostsSwitch from '../HostsSwitch.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    execCommand: vi.fn().mockResolvedValue({ stdout: '127.0.0.1 localhost\n', stderr: '', code: 0 }),
  },
}));

describe('hostsSwitch.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(HostsSwitch, {
      global: {
        provide: { pluginData: ref({}) },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
