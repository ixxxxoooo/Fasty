// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import ColorCompare from '../ColorCompare.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('colorCompare.vue', () => {
  it('组件能正常渲染空状态', async () => {
    const wrapper = mountWithI18n(ColorCompare, {
      global: { provide: { pluginData: {} } },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.text()).toContain('未识别到颜色');
    wrapper.unmount();
  });

  it('输入颜色后渲染色卡与对比面板', async () => {
    const wrapper = mountWithI18n(ColorCompare, {
      global: { provide: { pluginData: {} } },
    });
    await flushPromises();

    const textarea = wrapper.find('textarea');
    await textarea.setValue('#38bdf8 #ffffff #000000');
    await flushPromises();

    expect(wrapper.findAll('.color-card')).toHaveLength(3);
    expect(wrapper.findAll('.luminance-row').length).toBeGreaterThan(0);
    expect(wrapper.findAll('.matrix-cell').length).toBeGreaterThan(0);
    wrapper.unmount();
  });

  it('通过 pluginData 恢复上次输入', async () => {
    const wrapper = mountWithI18n(ColorCompare, {
      global: { provide: { pluginData: { content: '#ff0000 red' } } },
    });
    await flushPromises();
    expect(wrapper.findAll('.color-card')).toHaveLength(1);
    wrapper.unmount();
  });

  it('点击色卡 hex 复制到剪贴板', async () => {
    const wrapper = mountWithI18n(ColorCompare, {
      global: { provide: { pluginData: {} } },
    });
    await flushPromises();

    await wrapper.find('textarea').setValue('#38bdf8');
    await flushPromises();

    await wrapper.find('.hex-row').trigger('click');
    await flushPromises();

    const { fasty } = await import('@/services/fasty-api');
    expect(fasty.clipboard.write).toHaveBeenCalledWith('#38BDF8');
    wrapper.unmount();
  });
});
