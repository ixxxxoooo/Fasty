// @author ixxxxoooo
// ! 插件性能监控工具函数

import type { PluginRuntimeRow } from './types';

/** 格式化字节为可读字符串 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0)
    return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

/** 格式化 CPU 百分比 */
export function formatCpu(pct: number): string {
  if (!Number.isFinite(pct))
    return '0.0%';
  return `${pct.toFixed(1)}%`;
}

/** 格式化运行秒数 */
export function formatRunTime(seconds: number): string {
  if (!seconds || seconds < 0)
    return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0)
    return `${h}h ${m}m`;
  if (m > 0)
    return `${m}m ${s}s`;
  return `${s}s`;
}

/** 使用率对应的语义色 */
export function usageTone(pct: number): 'ok' | 'warn' | 'danger' {
  if (pct >= 80)
    return 'danger';
  if (pct >= 50)
    return 'warn';
  return 'ok';
}

/** 按运行态过滤插件行（不提供搜索子输入） */
export function filterPlugins(rows: PluginRuntimeRow[], statusFilter: string): PluginRuntimeRow[] {
  if (!statusFilter || statusFilter === 'all')
    return rows;
  return rows.filter(row => row.runtime_status === statusFilter);
}

/** 打开窗口数合计 */
export function totalOpenWindows(row: PluginRuntimeRow): number {
  return row.detach_window_count + (row.browser_window_count ?? row.ubrowser_window_count ?? 0);
}

/** 进程名是否像 WebKit 辅助进程 */
export function isWebKitHelperProcess(name: string, exe: string): boolean {
  const hay = `${name} ${exe}`.toLowerCase();
  return hay.includes('webkit') || hay.includes('webcontent') || hay.includes('networkprocess');
}
