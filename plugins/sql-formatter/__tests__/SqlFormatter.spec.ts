// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import SqlFormatter from '../SqlFormatter.vue';

// jsdom 没有 Worker；此处用真实算法模拟消息边界，取消行为由 client 单测覆盖。
vi.mock('../sqlWorkerClient', async () => {
  const { formatSql, minifySql } = await import('../sqlFormatUtils');
  return {
    createSqlWorkerClient: () => ({
      run: async (work: { sql: string, dialect: 'mysql', indent: number, mode: string }) => {
        return work.mode === 'format'
          ? formatSql(work.sql, work.dialect, work.indent)
          : minifySql(work.sql, work.dialect);
      },
      cancel: vi.fn(),
      dispose: vi.fn(),
    }),
  };
});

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

vi.mock('@/components/editor/CodeEditor.vue', () => ({
  default: {
    name: 'CodeEditor',
    props: ['modelValue', 'language', 'sqlDialect', 'dark', 'placeholder', 'readonly'],
    emits: ['update:modelValue', 'change'],
    template:
      '<textarea class="mock-editor" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
}));

describe('sqlFormatter.vue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** 左栏为输入编辑器，右栏为只读输出 */
  function editors(wrapper: ReturnType<typeof mountWithI18n>) {
    const [input, output] = wrapper.findAll<HTMLTextAreaElement>('.mock-editor');
    return { input, output };
  }

  it('工具栏提供带文字的格式化 / 压缩 / 复制 / 清空按钮并保留快捷键提示', async () => {
    const wrapper = mountWithI18n(SqlFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const buttons = wrapper.findAll('.pl-toolbar .pl-btn');
    expect(buttons.length).toBe(4);
    expect(buttons[0].attributes('title')).toContain('⌘⇧F');
    expect(buttons[1].attributes('title')).toContain('⌘⇧M');
    expect(buttons[0].text()).not.toBe('');
    wrapper.unmount();
  });

  it('输入 SQL 后自动格式化到右栏，且不改动左栏输入', async () => {
    const wrapper = mountWithI18n(SqlFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const { input, output } = editors(wrapper);
    const raw = 'select a, b from table_test where id = 10';
    await input.setValue(raw);
    vi.advanceTimersByTime(350);
    await flushPromises();

    expect(input.element.value).toBe(raw);
    expect(output.element.value).toContain('SELECT');
    expect(output.element.value).toContain('FROM');
    expect(output.element.value.split('\n').length).toBeGreaterThan(1);
    wrapper.unmount();
  });

  it('点击压缩后右栏为单行，且不会被自动格式化覆盖', async () => {
    const wrapper = mountWithI18n(SqlFormatter, { global: { provide: { pluginData: {} } } });
    await flushPromises();

    const { input, output } = editors(wrapper);
    await input.setValue('SELECT\n  a,\n  b\nFROM\n  table_test\nWHERE\n  id = 10');
    vi.advanceTimersByTime(350);
    await flushPromises();

    await wrapper.findAll('.pl-toolbar .pl-btn')[1].trigger('click');
    await flushPromises();
    const minified = output.element.value;
    expect(minified).not.toContain('\n');

    vi.advanceTimersByTime(500);
    await flushPromises();
    expect(output.element.value).toBe(minified);
    wrapper.unmount();
  });
});
