// @author ixxxxoooo
// 插件图标统一映射 — 供 SearchResults、SettingsView 等共用

import type { Component, PropType } from 'vue';
import {
  Activity,
  AppWindow,
  ArrowRightLeft,
  Binary,
  BookOpen,
  Bot,
  Braces,
  Calculator,
  CalendarDays,
  Camera,
  CheckSquare,
  Clipboard,
  ClipboardList,
  Clock,
  CloudSun,
  Command,
  Database,
  ExternalLink,
  File,
  FileDiff,
  FileEdit,
  FileScan,
  FileText,
  Fingerprint,
  Gauge,
  GitFork,
  Globe,
  HardDrive,
  Hash,
  Languages,
  Link,
  Lock,
  LogOut,
  Monitor,
  MonitorOff,
  Moon,
  Network,
  Palette,
  PawPrint,
  Pin,
  Power,
  Puzzle,
  RotateCw,
  Scan,
  ScanLine,
  ScanText,
  Search,
  Server,
  Settings,
  Sparkles,
  StickyNote,
  SunMoon,
  Trash2,
  TrendingUp,
  Wrench,
} from 'lucide-vue-next';
import { defineComponent, h } from 'vue';

import logoChatgpt from '../../plugins/ai-portal/assets/chatgpt.svg';
import logoClaude from '../../plugins/ai-portal/assets/claude.svg';
import logoDeepseek from '../../plugins/ai-portal/assets/deepseek.svg';
import logoDoubao from '../../plugins/ai-portal/assets/doubao.svg';
import logoGemini from '../../plugins/ai-portal/assets/gemini.svg';
import logoGlm from '../../plugins/ai-portal/assets/glm.svg';
import logoKimi from '../../plugins/ai-portal/assets/kimi.svg';

/**
 * 将 PNG/SVG logo 包装为可接收 size 的图标组件（供搜索列表使用）
 */
function makeLogoIcon(src: string, name: string): Component {
  return defineComponent({
    name,
    props: {
      size: { type: Number as PropType<number>, default: 20 },
    },
    setup(props) {
      return () =>
        h('img', {
          src,
          width: props.size,
          height: props.size,
          alt: '',
          draggable: false,
          style: {
            width: `${props.size}px`,
            height: `${props.size}px`,
            objectFit: 'contain',
            borderRadius: '4px',
            display: 'block',
          },
        });
    },
  });
}

/**
 * 插件图标名称 → Lucide / Logo 组件映射
 * 所有插件 manifest 中的 icon 字段都应在此注册
 */
export const pluginIconMap: Record<string, Component> = {
  'braces': Braces,
  'clock': Clock,
  'calculator': Calculator,
  'arrow-right-left': ArrowRightLeft,
  'clipboard': Clipboard,
  'clipboard-list': ClipboardList,
  'binary': Binary,
  'puzzle': Puzzle,
  'file-diff': FileDiff,
  'globe': Globe,
  'monitor': Monitor,
  'network': Network,
  'activity': Activity,
  'link': Link,
  'file-text': FileText,
  'hash': Hash,
  'fingerprint': Fingerprint,
  'languages': Languages,
  'file-edit': FileEdit,
  'camera': Camera,
  'database': Database,
  'book-open': BookOpen,
  // 系统级图标
  'settings': Settings,
  'command': Command,
  'search': Search,
  'tool': Wrench,
  'plugin': Puzzle,
  'app': AppWindow,
  'file': File,
  'sun-moon': SunMoon,
  // 系统控制
  'lock': Lock,
  'log-out': LogOut,
  'moon': Moon,
  'monitor-off': MonitorOff,
  'power': Power,
  'rotate-cw': RotateCw,
  'trash-2': Trash2,
  'hard-drive': HardDrive,
  'server': Server,
  'check-square': CheckSquare,
  'external-link': ExternalLink,
  'trending-up': TrendingUp,
  'sticky-note': StickyNote,
  'paw-print': PawPrint,
  'palette': Palette,
  'gauge': Gauge,
  // AI 相关图标
  'sparkles': Sparkles,
  'bot': Bot,
  'calendar-days': CalendarDays,
  // AI Portal 各品牌 Logo
  'ai-deepseek': makeLogoIcon(logoDeepseek, 'AiDeepseekIcon'),
  'ai-chatgpt': makeLogoIcon(logoChatgpt, 'AiChatgptIcon'),
  'ai-claude': makeLogoIcon(logoClaude, 'AiClaudeIcon'),
  'ai-gemini': makeLogoIcon(logoGemini, 'AiGeminiIcon'),
  'ai-doubao': makeLogoIcon(logoDoubao, 'AiDoubaoIcon'),
  'ai-kimi': makeLogoIcon(logoKimi, 'AiKimiIcon'),
  'ai-glm': makeLogoIcon(logoGlm, 'AiGlmIcon'),
  // OCR 与扫描文字图标
  'scan-text': ScanText,
  'scan-line': ScanLine,
  'file-scan': FileScan,
  'scan': Scan,
  'git-fork': GitFork,
  'pin': Pin,
  'cloud-sun': CloudSun,
};

/**
 * 获取插件图标组件
 * @param iconName manifest 中的 icon 字段值
 * @returns Lucide 图标组件，未匹配时返回 Puzzle
 */
export function getPluginIconComponent(iconName: string): Component {
  return pluginIconMap[iconName] ?? Puzzle;
}
