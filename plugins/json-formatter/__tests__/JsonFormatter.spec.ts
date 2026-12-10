// @author ixxxxoooo
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from 'vue-i18n';
import enUS from '@/locales/en-US';
import { mountWithI18n } from '@/utils/testUtils';
import JsonFormatter from '../JsonFormatter.vue';

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

const formatJsonMock = vi.fn().mockImplementation(async (input: string, indent: number = 2) => {
  try {
    const parsed = JSON.parse(input);
    return { success: true, data: JSON.stringify(parsed, null, indent) };
  }
  catch {
    return { success: false, error: 'Invalid JSON' };
  }
});

const minifyJsonMock = vi.fn().mockImplementation(async (input: string) => {
  try {
    const parsed = JSON.parse(input);
    return { success: true, data: JSON.stringify(parsed) };
  }
  catch {
    return { success: false, error: 'Invalid JSON' };
  }
});

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
    tools: {
      formatJson: (...args: unknown[]) => formatJsonMock(...args),
      minifyJson: (...args: unknown[]) => minifyJsonMock(...args),
    },
  },
}));

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    name: 'CodeEditor',
    props: ['modelValue', 'language', 'dark', 'placeholder', 'readonly', 'showLineNumbers'],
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

  it('英文模式也能渲染编辑器，不把 JSON 示例大括号当成翻译参数', () => {
    const i18n = createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': enUS } });
    const wrapper = mount(JsonFormatter, { global: { plugins: [i18n], provide: { pluginData: {} } } });
    expect(wrapper.find('.mock-editor').exists()).toBe(true);
    expect(wrapper.findAllComponents({ name: 'CodeEditor' })[0].props('placeholder')).toBe('Paste or enter JSON...');
    wrapper.unmount();
  });

  /** 左栏为输入编辑器，右栏为只读输出 */
  function editors(wrapper: ReturnType<typeof mountWithI18n>) {
    const [input, output] = wrapper.findAll<HTMLTextAreaElement>('.mock-editor');
    return { input, output };
  }

  it('工具栏提供带文字的格式化 / 压缩 / 复制 / 清空按钮并保留快捷键提示', async () => {
    const wrapper = mountWithI18n(JsonFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const buttons = wrapper.findAll('.pl-toolbar .pl-btn');
    expect(buttons.length).toBe(4);
    for (const btn of buttons) expect(btn.text().trim()).not.toBe('');
    expect(buttons[0].attributes('title')).toContain('⌘⇧F');
    expect(buttons[1].attributes('title')).toContain('⌘⇧M');
    wrapper.unmount();
  });

  it('输入 JSON 后自动格式化到右栏，左栏输入保持不变', async () => {
    const wrapper = mountWithI18n(JsonFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const { input, output } = editors(wrapper);
    const raw = '{"name":"fasty","version":1}';
    await input.setValue(raw);
    vi.advanceTimersByTime(350);
    await flushPromises();

    expect(input.element.value).toBe(raw);
    expect(output.element.value).toContain('  "name": "fasty"');
    wrapper.unmount();
  });

  it('点击压缩后右栏为单行，且不会被自动格式化覆盖', async () => {
    const wrapper = mountWithI18n(JsonFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const { input, output } = editors(wrapper);
    await input.setValue('{\n  "name": "fasty",\n  "version": 1\n}');
    vi.advanceTimersByTime(350);
    await flushPromises();

    await wrapper.findAll('.pl-toolbar .pl-btn')[1].trigger('click');
    await flushPromises();
    expect(output.element.value).toBe('{"name":"fasty","version":1}');

    vi.advanceTimersByTime(500);
    await flushPromises();
    expect(output.element.value).toBe('{"name":"fasty","version":1}');
    wrapper.unmount();
  });

  it('非法 JSON 显示错误状态并清空输出', async () => {
    const wrapper = mountWithI18n(JsonFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    await editors(wrapper).input.setValue('{oops');
    vi.advanceTimersByTime(350);
    await flushPromises();

    expect(wrapper.find('.pl-chip.bad').exists()).toBe(true);
    expect(wrapper.find('pre.err').text()).toContain('Invalid JSON');
    wrapper.unmount();
  });
});
