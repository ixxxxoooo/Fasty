// @author ixxxxoooo
// ! 插件性能监控 API 封装（走 fasty 注册表，不直连 invoke）

import type { PluginPerfSnapshot } from './types';
import { fasty } from '@/services/fasty-api';

/** 拉取完整性能快照 */
export async function fetchPerfSnapshot(): Promise<PluginPerfSnapshot> {
  return fasty.pluginPerf.getSnapshot() as Promise<PluginPerfSnapshot>;
}

/** 强制关闭指定窗口（label） */
export async function closePerfWindow(label: string): Promise<void> {
  await fasty.pluginPerf.closeWindow(label);
}
