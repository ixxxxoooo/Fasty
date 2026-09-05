// @author ygw
// 计算器组件测试
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import Calculator from '../Calculator.vue';

/** Mock Tauri calculate 接口 */
vi.mock('@/services/tauri', () => ({
  calculate: vi.fn().mockResolvedValue({
    success: true,
    data: '42',
    error: null,
  }),
}));

describe('Calculator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /** 测试表达式输入 */
  it('应能输入数学表达式', async () => {
    const wrapper = mount(Calculator);

    const input = wrapper.find('.calc-input');
    await input.setValue('2 + 3 * 4');

    expect((input.element as HTMLInputElement).value).toBe('2 + 3 * 4');
  });

  /** 测试计算按钮 */
  it('点击计算按钮应显示结果', async () => {
    const { calculate } = await import('@/services/tauri');
    const wrapper = mount(Calculator);

    await wrapper.find('.calc-input').setValue('2 + 3 * 4');
    await wrapper.find('.calc-btn.primary').trigger('click');

    expect(calculate).toHaveBeenCalledWith('2 + 3 * 4');
    expect(wrapper.find('.result-value').text()).toBe('42');
  });

  /** 测试空表达式时计算按钮禁用 */
  it('空表达式时计算按钮应禁用', () => {
    const wrapper = mount(Calculator);

    const calcBtn = wrapper.find('.calc-btn.primary');
    expect(calcBtn.attributes('disabled')).toBeDefined();
  });

  /** 测试 Enter 键触发计算 */
  it('输入框按 Enter 应触发计算', async () => {
    const { calculate } = await import('@/services/tauri');
    const wrapper = mount(Calculator);

    await wrapper.find('.calc-input').setValue('1 + 1');
    await wrapper.find('.calc-input').trigger('keyup.enter');

    expect(calculate).toHaveBeenCalledWith('1 + 1');
  });
});
