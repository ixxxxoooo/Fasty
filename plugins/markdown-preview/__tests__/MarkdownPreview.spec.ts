import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import MarkdownPreview from '../MarkdownPreview.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('markdownPreview.vue', () => {
  it('组件能正常渲染', async () => {
    const wrapper = mountWithI18n(MarkdownPreview, {
      global: {
        provide: { pluginData: { content: '# Hello' } },
      },
    });
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.md-preview').exists()).toBe(true);
    wrapper.unmount();
  });
});
