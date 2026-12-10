import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import TextDiff from '../TextDiff.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('textDiff.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(TextDiff, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    wrapper.unmount();
  });
});

describe('textDiff.vue 模式切换', () => {
  it('已有内容时默认进入左右对比，并按行对齐展示差异', async () => {
    const wrapper = mountWithI18n(TextDiff, {
      global: { provide: { pluginData: { leftText: 'a\nold\nz', rightText: 'a\nnew\nz' } } },
    });
    await flushPromises();
    expect(wrapper.findAll('.sd-row')).toHaveLength(3);
    expect(wrapper.find('.is-mod mark').text()).toBe('old');
    wrapper.unmount();
  });

  it('空内容时默认进入编辑模式，切换到对比后展示引导', async () => {
    const wrapper = mountWithI18n(TextDiff, { global: { provide: { pluginData: {} } } });
    await flushPromises();
    expect(wrapper.find('.editors-container').exists()).toBe(true);
    await wrapper.findAll('.pl-seg button')[0].trigger('click');
    expect(wrapper.find('.editors-container').exists()).toBe(false);
    expect(wrapper.find('.plugin-empty-state').exists()).toBe(true);
    wrapper.unmount();
  });
});
