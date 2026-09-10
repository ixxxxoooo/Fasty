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
    props: ['modelValue', 'language', 'sqlDialect', 'dark', 'placeholder'],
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

  it('工具栏按钮仅保留图标，不包含文本标签', async () => {
    const wrapper = mountWithI18n(SqlFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    // 工具栏中不应存在 .btn-label
    expect(wrapper.find('.btn-label').exists()).toBe(false);

    // 左侧应有 4 个操作按钮（格式化、压缩、复制、清空）
    const buttons = wrapper.findAll('.toolbar-left .tool-btn');
    expect(buttons.length).toBe(4);

    // 按钮的 title 应保留快捷键提示
    expect(buttons[0].attributes('title')).toContain('⌘⇧F');
    expect(buttons[1].attributes('title')).toContain('⌘⇧M');

    wrapper.unmount();
  });

  it('输入 SQL 内容后能自动触发格式化', async () => {
    const wrapper = mountWithI18n(SqlFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const editor = wrapper.find<HTMLTextAreaElement>('.mock-editor');
    await editor.setValue('select a, b from table_test where id = 10');

    // 前进定时器触发防抖
    vi.advanceTimersByTime(350);
    await flushPromises();

    // 自动格式化后关键字大写并换行
    expect(editor.element.value).toContain('SELECT');
    expect(editor.element.value).toContain('FROM');
    expect(editor.element.value).toContain('WHERE');
    expect(editor.element.value.split('\n').length).toBeGreaterThan(1);

    wrapper.unmount();
  });

  it('点击压缩按钮后不会被自动格式化反向覆盖', async () => {
    const wrapper = mountWithI18n(SqlFormatter, {
      global: {
        provide: { pluginData: {} },
      },
    });
    await flushPromises();

    const editor = wrapper.find<HTMLTextAreaElement>('.mock-editor');
    await editor.setValue('SELECT\n  a,\n  b\nFROM\n  table_test\nWHERE\n  id = 10');
    vi.advanceTimersByTime(350);
    await flushPromises();

    // 点击压缩按钮（第 2 个按钮）
    const minifyBtn = wrapper.findAll('.toolbar-left .tool-btn')[1];
    await minifyBtn.trigger('click');
    await flushPromises();

    const minifiedText = editor.element.value;
    expect(minifiedText).not.toContain('\n');

    // 再次等待一段时间，确保不会被自动格式化再次展开
    vi.advanceTimersByTime(500);
    await flushPromises();
    expect(editor.element.value).toBe(minifiedText);

    wrapper.unmount();
  });
});
