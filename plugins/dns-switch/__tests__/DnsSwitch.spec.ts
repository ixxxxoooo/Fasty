import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import DnsSwitch from '../DnsSwitch.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    execCommand: vi.fn().mockResolvedValue({ stdout: 'Wi-Fi\n', stderr: '', code: 0 }),
  },
}));

describe('dnsSwitch.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(DnsSwitch, {
      global: {
        provide: { pluginData: ref({}) },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
