// @author ixxxxoooo
// ! 插件性能监控工具函数与组件测试

import type { PluginRuntimeRow } from '../types';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountWithI18n } from '@/utils/testUtils';
import { filterPlugins, formatBytes, formatCpu, formatRunTime, totalOpenWindows, usageTone } from '../perfUtils';
import PluginPerfMonitor from '../PluginPerfMonitor.vue';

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
      visible: true,
      focused: true,
      width: 700,
      height: 480,
      kind: 'launcher',
      plugin_id: null,
      always_on_top: false,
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

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (cmd: string) => {
    if (cmd === 'get_plugin_perf_snapshot')
      return mockSnapshot;
    throw new Error(`unexpected command ${cmd}`);
  }),
}));

describe('perfUtils', () => {
  it('formatBytes / formatCpu / formatRunTime / usageTone', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toContain('KB');
    expect(formatCpu(12.34)).toBe('12.3%');
    expect(formatRunTime(65)).toBe('1m 5s');
    expect(usageTone(90)).toBe('danger');
    expect(usageTone(55)).toBe('warn');
    expect(usageTone(10)).toBe('ok');
  });

  it('filterPlugins 与 totalOpenWindows', () => {
    const rows = mockSnapshot.plugins;
    expect(filterPlugins(rows, 'ai', 'all')).toHaveLength(1);
    expect(filterPlugins(rows, '', 'idle')).toHaveLength(1);
    expect(totalOpenWindows(rows[0])).toBe(1);
  });
});

describe('pluginPerfMonitor.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('应加载快照并展示概览指标', async () => {
    const wrapper = mountWithI18n(PluginPerfMonitor);
    await flushPromises();
    expect(wrapper.text()).toContain('插件性能监控');
    expect(wrapper.text()).toMatch(/3\.2%|180/);
    expect(wrapper.text()).toContain('AI 聚合中文');
  });
});
