// @author ixxxxoooo
// 超级面板常量 — 常用工具元数据与默认配置

/** 默认常用工具 ID 列表 */
export const DEFAULT_CONFIGURED_TOOL_IDS = [
  'screenshot',
  'clipboard-history',
  'translator',
  'ai-chat',
  'memo',
  'calc-pad',
  'system-info',
  'json-formatter',
] as const;

/** 已知工具元数据（名称 i18n key、回退名称、图标） */
export const KNOWN_TOOLS_META: Record<string, { nameKey?: string, fallbackName: string, fallbackIcon?: string }> = {
  'screenshot': { nameKey: 'superPanel.tools.screenshot', fallbackName: '屏幕截图', fallbackIcon: 'camera' },
  'clipboard-history': {
    nameKey: 'superPanel.tools.clipboard',
    fallbackName: '剪贴板',
    fallbackIcon: 'clipboard-list',
  },
  'translator': { nameKey: 'superPanel.tools.translator', fallbackName: '翻译助手', fallbackIcon: 'languages' },
  'ai-chat': { nameKey: 'superPanel.tools.aiChat', fallbackName: 'AI 助手', fallbackIcon: 'bot' },
  'memo': { nameKey: 'superPanel.tools.memo', fallbackName: '便签备忘', fallbackIcon: 'sticky-note' },
  'calc-pad': { nameKey: 'superPanel.tools.calculator', fallbackName: '计算器', fallbackIcon: 'calculator' },
  'system-info': { nameKey: 'superPanel.tools.systemInfo', fallbackName: '系统监控', fallbackIcon: 'monitor' },
  'json-formatter': { fallbackName: 'JSON', fallbackIcon: 'braces' },
  'dictionary': { nameKey: 'superPanel.tools.dictionary', fallbackName: '简明词典', fallbackIcon: 'book-open' },
};
