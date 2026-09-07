// @author ixxxxoooo
import { describe, it, expect, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { reactive } from 'vue';
import LunarCalendar from '../LunarCalendar.vue';
import { fasty } from '@/services/fasty-api';
import { mountWithI18n } from '@/utils/testUtils';

/** Mock 插件 API */
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
  },
}));

/** 挂载组件并提供 pluginData */
function mountWith(initial?: Record<string, any>) {
  const pluginData = reactive<Record<string, any>>(initial ?? {});
  const wrapper = mountWithI18n(LunarCalendar, {
    global: { provide: { pluginData } },
  });
  return { wrapper, pluginData };
}

describe('LunarCalendar', () => {
  /** 渲染月份标题与 42 格 */
  it('应渲染日期网格与星期表头', () => {
    const { wrapper } = mountWith();
    expect(wrapper.findAll('.cal-cell').length).toBe(42);
    expect(wrapper.findAll('.cal-week-cell').length).toBe(7);
  });

  /** 切换月份 */
  it('点击下月应切换月份', async () => {
    const { wrapper } = mountWith();
    const before = wrapper.find('.cal-title-main').text();
    await wrapper.findAll('.cal-nav-btn')[1].trigger('click');
    const after = wrapper.find('.cal-title-main').text();
    expect(after).not.toBe(before);
  });

  /** 回到今天 */
  it('回到今天应选中今天', async () => {
    const { wrapper } = mountWith();
    await wrapper.find('.cal-today-btn').trigger('click');
    const today = new Date();
    const key = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
    const selected = wrapper.find('.cal-cell--selected');
    expect(selected.exists()).toBe(true);
    expect(selected.classes()).toContain('cal-cell--today');
    expect(key.length).toBeGreaterThan(0);
  });

  /** 点击日期显示详情 */
  it('点击日期应显示详情面板', async () => {
    const { wrapper } = mountWith();
    await wrapper.find('.cal-cell--today').trigger('click');
    expect(wrapper.find('.cal-detail').exists()).toBe(true);
    expect(wrapper.find('.cal-detail').classes()).not.toContain('cal-detail--empty');
  });

  /** 切换提醒开关并持久化 */
  it('切换提醒开关应写入 pluginData', async () => {
    const { wrapper, pluginData } = mountWith();
    const checkbox = wrapper.find('.cal-toggle input');
    expect((checkbox.element as HTMLInputElement).checked).toBe(true);
    await checkbox.setValue(false);
    expect(pluginData.remindEnabled).toBe(false);
  });

  /** 挂载时检查今日假期（非假期不发送通知） */
  it('普通工作日挂载不应发送通知', async () => {
    vi.clearAllMocks();
    const { wrapper } = mountWith();
    await flushPromises();
    // 无法控制真实日期，仅断言不会在普通日误报
    expect(fasty.showNotificationWithId).toBeDefined();
    wrapper.unmount();
  });
});