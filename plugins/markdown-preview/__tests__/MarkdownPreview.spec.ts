// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { mountWithI18n } from '@/utils/testUtils';
import MarkdownPreview from '../MarkdownPreview.vue';

const mockRoute = reactive<{ query: Record<string, string> }>({
  query: {},
});

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

describe('markdownPreview.vue', () => {
  beforeEach(() => {
    mockRoute.query = {};
    vi.clearAllMocks();
  });

  it('组件能正常渲染默认内容', async () => {
    const wrapper = mountWithI18n(MarkdownPreview);
    await flushPromises();
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.md-preview').exists()).toBe(true);
    const textarea = wrapper.find('.edit-textarea').element as HTMLTextAreaElement;
    expect(textarea.value).toContain('Markdown');
    wrapper.unmount();
  });

  it('优先使用 pluginData 中的 content', async () => {
    const wrapper = mountWithI18n(MarkdownPreview, {
      global: {
        provide: { pluginData: { content: '# Custom Heading' } },
      },
    });
    await flushPromises();
    const textarea = wrapper.find('.edit-textarea').element as HTMLTextAreaElement;
    expect(textarea.value).toBe('# Custom Heading');
    expect(wrapper.find('.markdown-body').html()).toContain('Custom Heading');
    wrapper.unmount();
  });

  it('优先使用 route.query 中的 initialContent 或 text', async () => {
    mockRoute.query = { initialContent: '## From Query' };
    const wrapper = mountWithI18n(MarkdownPreview, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();
    const textarea = wrapper.find('.edit-textarea').element as HTMLTextAreaElement;
    expect(textarea.value).toBe('## From Query');
    expect(wrapper.find('.markdown-body').html()).toContain('From Query');
    wrapper.unmount();
  });

  it('点击清空按钮可以清空输入与预览', async () => {
    const pluginData = { content: '# Test Clear' };
    const wrapper = mountWithI18n(MarkdownPreview, {
      global: {
        provide: { pluginData },
      },
    });
    await flushPromises();
    const clearBtn = wrapper.find('button[title="清空"]');
    expect(clearBtn.exists()).toBe(true);
    await clearBtn.trigger('click');
    await flushPromises();
    const textarea = wrapper.find('.edit-textarea').element as HTMLTextAreaElement;
    expect(textarea.value).toBe('');
    expect(pluginData.content).toBe('');
    wrapper.unmount();
  });

  it('支持切换视图模式（分栏、编辑、预览）', async () => {
    const wrapper = mountWithI18n(MarkdownPreview);
    await flushPromises();
    const modeBtns = wrapper.findAll('.mode-btn');
    expect(modeBtns.length).toBe(3);

    // 切换到仅编辑模式
    await modeBtns[1].trigger('click');
    expect(wrapper.find('.panels.edit').exists()).toBe(true);
    expect(wrapper.find('.edit-panel').exists()).toBe(true);
    expect(wrapper.find('.preview-panel').exists()).toBe(false);

    // 切换到仅预览模式
    await modeBtns[2].trigger('click');
    expect(wrapper.find('.panels.preview').exists()).toBe(true);
    expect(wrapper.find('.edit-panel').exists()).toBe(false);
    expect(wrapper.find('.preview-panel').exists()).toBe(true);

    wrapper.unmount();
  });

  it('支持复制 Markdown 与 HTML', async () => {
    const { fasty } = await import('@/services/fasty-api');
    const wrapper = mountWithI18n(MarkdownPreview, {
      global: {
        provide: { pluginData: { content: '# Copy Test' } },
      },
    });
    await flushPromises();
    const copyBtns = wrapper.findAll('.tool-btn');
    // 第二个 tool-btn 是 copyMarkdown
    await copyBtns[1].trigger('click');
    expect(fasty.clipboard.write).toHaveBeenCalledWith('# Copy Test');

    // 第三个 tool-btn 是 copyHtml
    await copyBtns[2].trigger('click');
    expect(fasty.clipboard.write).toHaveBeenCalled();
    wrapper.unmount();
  });
});
