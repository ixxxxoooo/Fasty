// @author ixxxxoooo
// 插件图标统一映射 — 供 SearchResults、SettingsView 等共用

import type { Component } from 'vue';
import {
  Braces,
  Clock,
  Calculator,
  Clipboard,
  ClipboardList,
  Binary,
  Puzzle,
  FileDiff,
  Globe,
  Monitor,
  Network,
  Activity,
  Link,
  FileText,
  Hash,
  Fingerprint,
  Languages,
  FileEdit,
  Camera,
  Settings,
  Command,
  Search,
  Wrench,
  AppWindow,
  File,
  SunMoon,
  Server,
  CheckSquare,
  ExternalLink,
  TrendingUp,
  StickyNote,
  PawPrint,
  Gauge,
  Sparkles,
  Bot,
  CalendarDays,
  Database,
  ScanText,
  ScanLine,
  Scan,
  FileScan,
  Pin,
} from 'lucide-vue-next';

/**
 * 插件图标名称 → Lucide 组件映射
 * 所有插件 manifest 中的 icon 字段都应在此注册
 */
export const pluginIconMap: Record<string, Component> = {
  braces: Braces,
  clock: Clock,
  calculator: Calculator,
  clipboard: Clipboard,
  'clipboard-list': ClipboardList,
  binary: Binary,
  puzzle: Puzzle,
  'file-diff': FileDiff,
  globe: Globe,
  monitor: Monitor,
  network: Network,
  activity: Activity,
  link: Link,
  'file-text': FileText,
  hash: Hash,
  fingerprint: Fingerprint,
  languages: Languages,
  'file-edit': FileEdit,
  camera: Camera,
  database: Database,
  // 系统级图标
  settings: Settings,
  command: Command,
  search: Search,
  tool: Wrench,
  plugin: Puzzle,
  app: AppWindow,
  file: File,
  'sun-moon': SunMoon,
  server: Server,
  'check-square': CheckSquare,
  'external-link': ExternalLink,
  'trending-up': TrendingUp,
  'sticky-note': StickyNote,
  'paw-print': PawPrint,
  gauge: Gauge,
  // AI 相关图标
  sparkles: Sparkles,
  bot: Bot,
  'calendar-days': CalendarDays,
  // OCR 与扫描文字图标
  'scan-text': ScanText,
  'scan-line': ScanLine,
  'file-scan': FileScan,
  scan: Scan,
  pin: Pin,
};

/**
 * 获取插件图标组件
 * @param iconName manifest 中的 icon 字段值
 * @returns Lucide 图标组件，未匹配时返回 Puzzle
 */
export function getPluginIconComponent(iconName: string): Component {
  return pluginIconMap[iconName] ?? Puzzle;
}
