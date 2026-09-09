// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import JsonFormatter from '../JsonFormatter.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

vi.mock('@/services/tauri', () => ({
  formatJson: vi.fn().mockImplementation(async (input: string, indent: number = 2) => {
    try {
      const parsed = JSON.parse(input);
      return { success: true, data: JSON.stringify(parsed, null, indent) };
    }
    catch {
      return { success: false, error: 'Invalid JSON' };
    }
  }),
  minifyJson: vi.fn().mockImplementation(async (input: string) => {
    try {
      const parsed = JSON.parse(input);
      return { success: true, data: JSON.stringify(parsed) };
    }
    catch {
      return { success: false, error: 'Invalid JSON' };
    }
  }),
}));

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    name: 'CodeEditor',
    props: ['modelValue', 'language', 'dark', 'placeholder'],
    emits: ['update:modelValue', 'change'],
    template:
      '<textarea class="mock-editor" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}));

describe('jsonFormatter.vue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('组件能正常渲染，工具栏按钮包含图文标签且保留快捷键提示', async () => {
    const wrapper = mountWithI18n(JsonFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    expect(wrapper.exists()).toBe(true);

    const buttons = wrapper.findAll('.toolbar-left .tool-btn');
    expect(buttons.length).toBe(4);
    expect(buttons[0].text()).toContain('格式化');
    expect(buttons[1].text()).toContain('压缩');
    expect(buttons[2].text()).toContain('复制');
    expect(buttons[3].text()).toContain('清空');
    expect(buttons[0].attributes('title')).toContain('⌘⇧F');
    expect(buttons[1].attributes('title')).toContain('⌘⇧M');

    wrapper.unmount();
  });

  it('输入 JSON 内容后能自动触发格式化', async () => {
    const wrapper = mountWithI18n(JsonFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const editor = wrapper.find<HTMLTextAreaElement>('.mock-editor');
    await editor.setValue('{"name":"fasty","version":1}');

    vi.advanceTimersByTime(350);
    await flushPromises();

    // 自动格式化后包含缩进换行
    expect(editor.element.value).toContain('\n');
    expect(editor.element.value).toContain('  "name": "fasty"');

    wrapper.unmount();
  });

  it('点击压缩按钮后不会被自动格式化反向覆盖', async () => {
    const wrapper = mountWithI18n(JsonFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const editor = wrapper.find<HTMLTextAreaElement>('.mock-editor');
    await editor.setValue('{\n  "name": "fasty",\n  "version": 1\n}');
    vi.advanceTimersByTime(350);
    await flushPromises();

    const minifyBtn = wrapper.findAll('.toolbar-left .tool-btn')[1];
    await minifyBtn.trigger('click');
    await flushPromises();

    const minifiedText = editor.element.value;
    expect(minifiedText).toBe('{"name":"fasty","version":1}');

    vi.advanceTimersByTime(500);
    await flushPromises();
    expect(editor.element.value).toBe(minifiedText);

    wrapper.unmount();
  });
});
