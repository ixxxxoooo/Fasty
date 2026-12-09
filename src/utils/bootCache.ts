// @author ixxxxoooo
/**
 * 启动期同步缓存 — 在 IPC 返回前先应用主题/语言/紧凑模式与默认列表，
 * 减少首次唤起时的白屏/空列表闪烁。
 */

import type { ThemeMode } from '@/stores/settings';
import type { SearchItem } from '@/types';
import { logger } from '@/utils/logger';

const THEME_KEY = 'fasty-boot-theme';
const LANGUAGE_KEY = 'fasty-boot-language';
const COMPACT_KEY = 'fasty-boot-compact';
const DEFAULT_ITEMS_KEY = 'fasty-boot-default-items';

const THEME_VALUES: ThemeMode[] = ['light', 'dark', 'system'];

export interface BootUiCache {
  theme: ThemeMode
  language: string
  compactMode: boolean
}

/** 读取上次成功加载的 UI 设置（同步） */
export function readBootUiCache(): Partial<BootUiCache> {
  try {
    const themeRaw = localStorage.getItem(THEME_KEY);
    const language = localStorage.getItem(LANGUAGE_KEY) ?? undefined;
    const compactRaw = localStorage.getItem(COMPACT_KEY);
    const result: Partial<BootUiCache> = {};
    if (themeRaw && THEME_VALUES.includes(themeRaw as ThemeMode)) {
      result.theme = themeRaw as ThemeMode;
    }
    if (language)
      result.language = language;
    if (compactRaw === 'true' || compactRaw === 'false') {
      result.compactMode = compactRaw === 'true';
    }
    return result;
  }
  catch (e: unknown) {
    logger.debug('bootCache', '读取 UI 启动缓存失败', e);
    return {};
  }
}

/** 启动语言：优先取上次缓存，其次按系统语言推断，保证首帧与后续设置一致 */
export function resolveBootLocale(): 'en-US' | 'zh-CN' {
  const cached = readBootUiCache().language;
  if (cached === 'zh-CN' || cached === 'en-US')
    return cached;
  const system = typeof navigator !== 'undefined' ? navigator.language : '';
  return system.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US';
}

/** 持久化 UI 设置缓存 */
export function writeBootUiCache(partial: Partial<BootUiCache>) {
  try {
    if (partial.theme)
      localStorage.setItem(THEME_KEY, partial.theme);
    if (partial.language)
      localStorage.setItem(LANGUAGE_KEY, partial.language);
    if (typeof partial.compactMode === 'boolean') {
      localStorage.setItem(COMPACT_KEY, String(partial.compactMode));
    }
  }
  catch (e: unknown) {
    logger.debug('bootCache', '写入 UI 启动缓存失败（配额/隐私模式可忽略）', e);
  }
}

/** 在 Vue 挂载前同步应用主题类，避免透明窗下默认白底闪一下 */
export function applyBootThemeEarly() {
  const { theme } = readBootUiCache();
  const mode = theme ?? 'system';
  const root = document.documentElement;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
}

/** 读取缓存的默认插件列表 */
export function readCachedDefaultItems(): SearchItem[] | null {
  try {
    const raw = localStorage.getItem(DEFAULT_ITEMS_KEY);
    if (!raw)
      return null;
    const parsed = JSON.parse(raw) as SearchItem[];
    // 空数组视为无效缓存（可能是异步初始化竞态写入的脏数据）
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  }
  catch (e: unknown) {
    logger.debug('bootCache', '读取默认插件列表缓存失败', e);
    return null;
  }
}

/** 写入默认插件列表缓存 */
export function writeCachedDefaultItems(items: SearchItem[]) {
  try {
    localStorage.setItem(DEFAULT_ITEMS_KEY, JSON.stringify(items));
  }
  catch (e: unknown) {
    logger.debug('bootCache', '写入默认插件列表缓存失败', e);
  }
}
