// @author ixxxxoooo
// ! 插件性能监控工具函数与组件测试

import type { PluginRuntimeRow } from '../types';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import {
  filterPlugins,
  formatBytes,
  formatCpu,
  formatRunTime,
  isWebKitHelperProcess,
  totalOpenWindows,
  usageTone,
} from '../perfUtils';
import PluginPerfMonitor from '../PluginPerfMonitor.vue';

const mockGetSnapshot = vi.fn();
const mockCloseWindow = vi.fn();

vi.mock('@/services/fasty-api', () => ({
  fasty: {
    pluginPerf: {
      getSnapshot: (...args: unknown[]) => mockGetSnapshot(...args),
      closeWindow: (...args: unknown[]) => mockCloseWindow(...args),
    },
  },
}));

const mockSnapshot = {
  collected_at: Date.now(),
  host: {
    system_cpu: 12.5,
    system_memory_used: 8_000_000_000,
    system_memory_total: 16_000_000_000,
    system_memory_percent: 50,
    fasty_cpu: 3.2,
    fasty_memory: 180_000_000,
    fasty_process_count: 2,
    window_count: 3,
    visible_window_count: 2,
    browser_count: 1,
    ubrowser_count: 1,
    plugin_total: 2,
    plugin_enabled: 2,
    plugin_active: 1,
  },
  plugins: [
    {
      id: 'ai-portal',
      name: 'AI 聚合中文',
      icon: 'sparkles',
      version: '1.0.0',
      category: 'ai',
      enabled: true,
      installed: true,
      is_builtin: true,
      feature_count: 7,
      permission_count: 3,
      detach_window_count: 0,
      browser_window_count: 1,
      ubrowser_window_count: 1,
      background_task_count: 0,
      background_running_count: 0,
      runtime_status: 'active',
    },
    {
      id: 'calc-pad',
      name: '计算器',
      icon: 'calculator',
      version: '1.0.0',
      category: 'utility',
      enabled: true,
      installed: true,
      is_builtin: true,
      feature_count: 1,
      permission_count: 0,
      detach_window_count: 0,
      browser_window_count: 0,
      ubrowser_window_count: 0,
      background_task_count: 0,
      background_running_count: 0,
      runtime_status: 'idle',
    },
  ] satisfies PluginRuntimeRow[],
  windows: [
    {
      label: 'launcher',
      title: 'Fasty',
      display_name: 'Fasty Launcher',
      visible: true,
      focused: true,
      width: 700,
      height: 480,
      kind: 'launcher',
      plugin_id: null,
      always_on_top: false,
      url: null,
      closable: false,
    },
    {
      label: 'fbrowser_ai_chatgpt',
      title: 'ChatGPT',
      display_name: 'ChatGPT',
      visible: true,
      focused: false,
      width: 1100,
      height: 760,
      kind: 'browser',
      plugin_id: 'ai-portal',
      always_on_top: false,
      url: 'https://chatgpt.com',
      closable: true,
    },
  ],
  fasty_processes: [
    {
      pid: 1,
      name: 'Fasty',
      cpu_usage: 2.1,
      memory: 120_000_000,
      status: 'Run',
      exe: '/Applications/Fasty.app',
      run_time: 3600,
      user: '',
    },
  ],
  background_tasks: [],
};

describe('perfUtils', () => {
  it('formatBytes / formatCpu / formatRunTime / usageTone', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toContain('KB');
    expect(formatCpu(12.34)).toBe('12.3%');
    expect(formatRunTime(65)).toBe('1m 5s');
    expect(usageTone(90)).toBe('danger');
    expect(usageTone(55)).toBe('warn');
    expect(usageTone(10)).toBe('ok');
    expect(isWebKitHelperProcess('com.apple.WebKit.WebContent', '')).toBe(true);
  });

  it('filterPlugins 与 totalOpenWindows', () => {
    const rows = mockSnapshot.plugins;
    expect(filterPlugins(rows, 'all')).toHaveLength(2);
    expect(filterPlugins(rows, 'idle')).toHaveLength(1);
    expect(totalOpenWindows(rows[0])).toBe(1);
  });
});

describe('pluginPerfMonitor.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSnapshot.mockResolvedValue(mockSnapshot);
    mockCloseWindow.mockResolvedValue(undefined);
  });

  it('应加载快照并展示概览指标，且无搜索输入框', async () => {
    const wrapper = mountWithI18n(PluginPerfMonitor);
    await flushPromises();
    expect(wrapper.text()).toContain('插件性能监控');
    expect(wrapper.text()).toMatch(/3\.2%|180/);
    expect(wrapper.text()).toContain('AI 聚合中文');
    expect(wrapper.find('input.search').exists()).toBe(false);
    expect(wrapper.find('input[type="text"]').exists()).toBe(false);
  });

  it('窗口 Tab 应能关闭 Fasty 浏览器窗口', async () => {
    const wrapper = mountWithI18n(PluginPerfMonitor);
    await flushPromises();
    const windowsTab = wrapper.findAll('.tab').find(n => n.text().includes('窗口'));
    expect(windowsTab).toBeTruthy();
    await windowsTab!.trigger('click');
    expect(wrapper.text()).toContain('ChatGPT');
    expect(wrapper.text()).toContain('Fasty 浏览器');
    const closeBtn = wrapper.find('.close-btn');
    expect(closeBtn.exists()).toBe(true);
    await closeBtn.trigger('click');
    await flushPromises();
    expect(mockCloseWindow).toHaveBeenCalledWith('fbrowser_ai_chatgpt');
  });

  it('状态筛选下拉框应位于选项卡栏右侧并在非插件 Tab 下隐藏', async () => {
    const wrapper = mountWithI18n(PluginPerfMonitor);
    await flushPromises();

    // 默认插件 Tab 下，下拉框位于 tabs-bar 内的 tab-extra 区域
    const tabsBar = wrapper.find('.tabs-bar');
    expect(tabsBar.exists()).toBe(true);
    expect(tabsBar.find('.tab-extra select.filter').exists()).toBe(true);

    // 切换到窗口 Tab，下拉框应不再显示
    const windowsTab = wrapper.findAll('.tab').find(n => n.text().includes('窗口'));
    await windowsTab!.trigger('click');
    expect(wrapper.find('.tab-extra select.filter').exists()).toBe(false);

    // 切回插件 Tab，下拉框恢复且筛选功能正常
    const pluginsTab = wrapper.findAll('.tab').find(n => n.text().includes('插件'));
    await pluginsTab!.trigger('click');
    const select = wrapper.find<HTMLSelectElement>('.tab-extra select.filter');
    expect(select.exists()).toBe(true);
    await select.setValue('idle');
    await flushPromises();
    expect(wrapper.text()).toContain('计算器');
    expect(wrapper.text()).not.toContain('AI 聚合中文');
  });
});
