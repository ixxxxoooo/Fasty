// @author ixxxxoooo
// 托盘信息面板工具函数 — 动作字符串构造、剪贴板摘要

import type { SearchItem } from '@/types';

/** 面板向 Rust 托盘发送动作所用事件名（见 src-tauri/src/app/tray_panel.rs） */
export const TRAY_PANEL_ACTION_EVENT = 'tray-panel-action';

/** 面板内最多展示的搜索结果数 */
export const MAX_PANEL_HITS = 6;
/** 面板内「最近复制」条数 */
export const MAX_PANEL_CLIPS = 3;
/** 面板内常用工具条数 */
export const MAX_PANEL_TOOLS = 6;
/** 搜索防抖（毫秒） */
export const PANEL_SEARCH_DEBOUNCE_MS = 120;
/** 剪贴板摘要最大字符数 */
const CLIP_PREVIEW_MAX = 60;

/** 构造「打开插件」动作 */
export function pluginAction(pluginId: string): string {
  return `plugin:${pluginId}`;
}

/** 搜索结果是否可在面板内直接打开（插件 / 应用） */
export function isPanelHit(item: SearchItem): boolean {
  return item.item_type === 'plugin' || item.item_type === 'app';
}

/** 取搜索结果中的插件 ID（仅插件类型有效） */
export function hitPluginId(item: SearchItem): string {
  return item.plugin_id || item.id;
}

/** 剪贴板条目摘要：折叠空白并截断 */
export function clipPreview(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > CLIP_PREVIEW_MAX ? `${flat.slice(0, CLIP_PREVIEW_MAX)}…` : flat;
}
