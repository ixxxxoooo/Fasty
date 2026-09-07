import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import DesktopPet from '../DesktopPet.vue';

vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({
    label: 'desktop-pet',
    setAlwaysOnTop: vi.fn().mockResolvedValue(undefined),
    destroy: vi.fn().mockResolvedValue(undefined),
  }),
}));

describe('desktopPet.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(DesktopPet, {
      global: {
        provide: { pluginData: ref({}) },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});
