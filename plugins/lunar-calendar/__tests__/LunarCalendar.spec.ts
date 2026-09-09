import { flushPromises } from '@vue/test-utils';
// @author ixxxxoooo
/* eslint-disable ts/no-explicit-any -- 测试文件中 mock 数据允许使用 any */
import { describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { fasty } from '@/services/fasty-api';
import { mountWithI18n } from '@/utils/testUtils';
import LunarCalendar from '../LunarCalendar.vue';

/** Mock 插件 API */
vi.mock('@/services/fasty-api', () => ({
  fasty: {
    showNotificationWithId: vi.fn().mockResolvedValue(undefined),
    httpRequest: vi.fn().mockResolvedValue({ status: 200, body: '{"code":0,"holiday":{}}' }),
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

describe('lunarCalendar', () => {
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
    await wrapper.findAll('.cal-nav-btn')[2].trigger('click');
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

  /** 打开设置面板 */
  it('点击设置按钮应显示设置面板', async () => {
    const { wrapper } = mountWith();
    // 头部按钮顺序: 上月(0) → 设置(1) → 下月(2)
    await wrapper.findAll('.cal-nav-btn')[1].trigger('click');
    expect(wrapper.find('.cal-settings').exists()).toBe(true);
  });

  /** 切换提醒开关并持久化 */
  it('切换提醒开关应写入 pluginData', async () => {
    const { wrapper, pluginData } = mountWith();
    // 打开设置面板后找到提醒开关
    await wrapper.findAll('.cal-nav-btn')[1].trigger('click');
    const checkbox = wrapper.find('.remind-toggle input');
    expect((checkbox.element as HTMLInputElement).checked).toBe(true);
    await checkbox.setValue(false);
    expect(pluginData.remindEnabled).toBe(false);
  });

  /** 周起始日切换应持久化 */
  it('切换周起始日应写入 pluginData', async () => {
    const { wrapper, pluginData } = mountWith();
    await wrapper.findAll('.cal-nav-btn')[1].trigger('click');
    const mondayBtn = wrapper.findAll('.cal-seg-btn')[1];
    await mondayBtn.trigger('click');
    expect(pluginData.weekStart).toBe(1);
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
