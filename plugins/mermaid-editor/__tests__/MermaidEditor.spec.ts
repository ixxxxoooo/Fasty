// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import MermaidEditor from '../MermaidEditor.vue';

vi.mock('mermaid', () => ({
  default: {
    initialize: vi.fn(),
    render: vi.fn(async () => ({ svg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>' })),
  },
}));

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    clipboard: {
      write: vi.fn().mockResolvedValue(true),
      getHistory: vi.fn().mockResolvedValue([]),
    },
    ai: {
      chatStream: vi.fn(async (_opts: unknown, onChunk: (c: { type: string }) => void) => {
        onChunk({ type: 'done' });
      }),
    },
    showSaveDialog: vi.fn(),
    fs: {
      writeFile: vi.fn(),
      writeBinary: vi.fn(),
    },
  },
}));

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    name: 'CodeEditor',
    props: ['modelValue', 'language', 'dark', 'placeholder'],
    template:
      '<textarea class="mock-editor" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}));

describe('mermaidEditor.vue', () => {
  it('组件能正常渲染工具栏与分栏', async () => {
    const wrapper = mountWithI18n(MermaidEditor, {
      global: {
        provide: { pluginData: { content: 'flowchart TD\n  A-->B' } },
      },
    });
    await flushPromises();
    expect(wrapper.find('.mermaid-editor').exists()).toBe(true);
    expect(wrapper.find('.toolbar').exists()).toBe(true);
    expect(wrapper.find('.panels').exists()).toBe(true);
    wrapper.unmount();
  });
});
