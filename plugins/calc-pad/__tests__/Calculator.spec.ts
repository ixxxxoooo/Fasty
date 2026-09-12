import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
// 计算稿纸组件测试
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fasty } from '@/services/fasty-api';
import { mountWithI18n } from '@/utils/testUtils';
import Calculator from '../Calculator.vue';

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    tools: {
      calculate: vi.fn().mockResolvedValue({
        success: true,
        data: '42',
        error: null,
      }),
    },
    clipboard: { write: vi.fn().mockResolvedValue(true) },
  },
}));

/** Mock vue-router */
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('calculator (CalcPad)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** 测试多行输入 */
  it('应能输入多行表达式', async () => {
    const wrapper = mountWithI18n(Calculator);

    const textarea = wrapper.find('.calc-textarea');
    await textarea.setValue('2 + 3 * 4');

    expect((textarea.element as HTMLTextAreaElement).value).toBe('2 + 3 * 4');
  });

  /** 测试输入后自动计算 */
  it('输入表达式后应自动显示结果', async () => {
    const wrapper = mountWithI18n(Calculator);

    await wrapper.find('.calc-textarea').setValue('2 + 3 * 4');
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(fasty.tools.calculate).toHaveBeenCalled();
    expect(wrapper.find('.result-value').text()).toContain('42');
  });

  /** 测试清空按钮 */
  it('点击清空应清除输入', async () => {
    const wrapper = mountWithI18n(Calculator);

    await wrapper.find('.calc-textarea').setValue('1 + 1');
    await wrapper.find('.clear-btn').trigger('click');

    expect((wrapper.find('.calc-textarea').element as HTMLTextAreaElement).value).toBe('');
  });
});
