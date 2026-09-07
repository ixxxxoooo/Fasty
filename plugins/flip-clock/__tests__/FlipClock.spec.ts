// @author ixxxxoooo
//! 翻页时钟插件单元测试
import { describe, it, expect, vi } from 'vitest';
import { ref, nextTick } from 'vue';
import { mount } from '@vue/test-utils';
import { formatTimeDigits, formatDisplayDate } from '../timeUtils';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: ref('zh-CN') }),
}));

import FlipClock from '../FlipClock.vue';

describe('flip-clock timeUtils', () => {
  it('24小时制时间格式化应补零', () => {
    const d = new Date(2026, 8, 7, 9, 5, 3); // 09:05:03
    const res = formatTimeDigits(d, false);
    expect(res.hours).toBe('09');
    expect(res.minutes).toBe('05');
    expect(res.seconds).toBe('03');
    expect(res.ampm).toBe('');
  });

  it('12小时制下午时间应转换为12小时并标记PM', () => {
    const d = new Date(2026, 8, 7, 14, 30, 45); // 14:30:45
    const res = formatTimeDigits(d, true);
    expect(res.hours).toBe('02');
    expect(res.minutes).toBe('30');
    expect(res.seconds).toBe('45');
    expect(res.ampm).toBe('PM');
  });

  it('12小时制午夜0点应显示为12并标记AM', () => {
    const d = new Date(2026, 8, 7, 0, 15, 0); // 00:15:00
    const res = formatTimeDigits(d, true);
    expect(res.hours).toBe('12');
    expect(res.minutes).toBe('15');
    expect(res.seconds).toBe('00');
    expect(res.ampm).toBe('AM');
  });

  it('12小时制中午12点应显示为12并标记PM', () => {
    const d = new Date(2026, 8, 7, 12, 0, 0); // 12:00:00
    const res = formatTimeDigits(d, true);
    expect(res.hours).toBe('12');
    expect(res.minutes).toBe('00');
    expect(res.seconds).toBe('00');
    expect(res.ampm).toBe('PM');
  });

  it('日期格式化应返回正确的年、月、日、星期', () => {
    const d = new Date(2026, 8, 7); // 2026年9月7日 (周一)
    const res = formatDisplayDate(d);
    expect(res.year).toBe('2026');
    expect(res.month).toBe('09');
    expect(res.day).toBe('07');
    expect(res.dayOfWeekKey).toBe('mon');
  });
});

describe('FlipClock Component', () => {
  it('应能正确挂载并渲染时钟卡片与HUD元素', async () => {
    const wrapper = mount(FlipClock, {
      global: {
        mocks: {
          $t: (k: string) => k,
        },
        provide: {
          pluginData: ref({}),
        },
      },
    });
    await nextTick();

    expect(wrapper.find('.clock-display').exists()).toBe(true);
    expect(wrapper.findAll('.flip-card-unit').length).toBeGreaterThanOrEqual(4);
    expect(wrapper.find('.clock-hud').exists()).toBe(true);
    wrapper.unmount();
  });
});
