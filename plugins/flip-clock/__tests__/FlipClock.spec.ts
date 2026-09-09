import { mount } from '@vue/test-utils';
// @author ixxxxoooo
// ! 翻页时钟插件单元测试
import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import FlipClock from '../FlipClock.vue';

import { formatDisplayDate, formatTimeDigits } from '../timeUtils';

vi.mock('vue-i18n', () => ({
  useI18n: () => ({ t: (k: string) => k, locale: ref('zh-CN') }),
}));

const mockSetSize = vi.fn().mockResolvedValue(undefined);
const mockSetAlwaysOnTop = vi.fn().mockResolvedValue(undefined);

vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({
    label: 'detached-flip-clock',
    setSize: mockSetSize,
    setAlwaysOnTop: mockSetAlwaysOnTop,
    destroy: vi.fn(),
    startDragging: vi.fn(),
  }),
}));

vi.mock('@tauri-apps/api/dpi', () => ({
  LogicalSize: class {
    width: number;
    height: number;
    constructor(w: number, h: number) {
      this.width = w;
      this.height = h;
    }
  },
}));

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

describe('flipClock Component', () => {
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
    // 默认开启秒数，应渲染 6 张卡片 (时2 + 分2 + 秒2)
    expect(wrapper.findAll('.flip-card-unit')).toHaveLength(6);
    expect(wrapper.find('.clock-hud').exists()).toBe(true);
    // 挂载时应自适应调整窗口尺寸
    expect(mockSetSize).toHaveBeenCalled();
    wrapper.unmount();
  });

  it('切换秒钟显隐时应更新卡片数量并自动调整窗口尺寸', async () => {
    mockSetSize.mockClear();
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

    // 默认 6 张卡片
    expect(wrapper.findAll('.flip-card-unit')).toHaveLength(6);

    // 点击 HUD 的第二个按钮（秒钟切换按钮）关闭秒
    const hudButtons = wrapper.findAll('.hud-btn');
    const secondsBtn = hudButtons[1];
    await secondsBtn.trigger('click');
    await nextTick();

    // 关闭秒后应减少为 4 张卡片
    expect(wrapper.findAll('.flip-card-unit')).toHaveLength(4);
    // 触发了窗口缩小
    expect(mockSetSize).toHaveBeenCalled();

    // 再次点击开启秒
    await secondsBtn.trigger('click');
    await nextTick();

    // 恢复为 6 张卡片并触发窗口扩展
    expect(wrapper.findAll('.flip-card-unit')).toHaveLength(6);

    wrapper.unmount();
  });

  it('设置抽屉支持展开、显示各项配置及滚动容器并能正确关闭', async () => {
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

    // 默认设置抽屉未显示
    expect(wrapper.find('.settings-drawer').exists()).toBe(false);

    // 找到 HUD 的设置按钮并点击展开
    const hudButtons = wrapper.findAll('.hud-btn');
    const settingsBtn = hudButtons.find(btn => btn.attributes('title')?.includes('settings'));
    expect(settingsBtn).toBeDefined();
    await settingsBtn!.trigger('click');
    await nextTick();

    // 设置抽屉已展开并包含 head、可滚动的 body
    const drawer = wrapper.find('.settings-drawer');
    expect(drawer.exists()).toBe(true);
    const head = wrapper.find('.settings-head');
    expect(head.exists()).toBe(true);
    const body = wrapper.find('.settings-body');
    expect(body.exists()).toBe(true);

    // 检查设置项：4 个开关行 (秒, 12h, 日期, 音效) + 3 个主题按钮
    expect(wrapper.findAll('.setting-row')).toHaveLength(4);
    expect(wrapper.findAll('.theme-btn')).toHaveLength(3);

    // 点击右上角关闭按钮
    const closeBtn = wrapper.find('.settings-close');
    expect(closeBtn.exists()).toBe(true);
    await closeBtn.trigger('click');
    await nextTick();

    // 抽屉应收起
    expect(wrapper.find('.settings-drawer').exists()).toBe(false);

    wrapper.unmount();
  });
});
