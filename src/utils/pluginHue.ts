// @author ixxxxoooo
// 插件分类色相：同一分类共享基准色相，插件在其上做小幅偏移，形成「同族不同色」的图标配色。
// 与 prototype/icons.js 的 META 保持一致。

/** 分类基准色相（HSL 色相角，0~360） */
const CATEGORY_HUE = {
  dev: 245,
  text: 18,
  work: 150,
  sys: 215,
  net: 182,
  design: 332,
  ai: 290,
  widget: 44,
} as const;

type CategoryKey = keyof typeof CATEGORY_HUE;

/** 未归类（设置项 / 网页快搜等）使用的中性蓝 */
export const DEFAULT_PLUGIN_HUE = CATEGORY_HUE.sys;

/** 插件 → [分类, 色相偏移] */
const PLUGIN_HUE_META: Readonly<Record<string, readonly [CategoryKey, number]>> = {
  'json-formatter': ['dev', 0],
  'sql-formatter': ['dev', 12],
  'base64-codec': ['dev', -10],
  'url-codec': ['dev', 8],
  'hash-calculator': ['dev', -14],
  'uuid-generator': ['dev', 16],
  'timestamp-converter': ['dev', -6],
  'text-diff': ['dev', 4],
  'markdown-preview': ['dev', -18],
  'mermaid-editor': ['dev', 20],
  'word-counter': ['text', 0],
  'dictionary': ['text', 14],
  'translator': ['text', -12],
  'novel-reader': ['text', 24],
  'ocr': ['text', -22],
  'todo-list': ['work', 0],
  'memo': ['work', 14],
  'sticky-notes': ['work', -14],
  'clipboard-history': ['work', 26],
  'batch-rename': ['work', -24],
  'calc-pad': ['work', 8],
  'unit-convert': ['work', -8],
  'web-launcher': ['work', 20],
  'system-info': ['sys', 0],
  'process-manager': ['sys', 14],
  'system-control': ['sys', -16],
  'theme-switch': ['sys', 26],
  'plugin-perf-monitor': ['sys', -26],
  'ip-query': ['net', 0],
  'speed-test': ['net', 14],
  'port-scanner': ['net', -14],
  'dns-switch': ['net', 26],
  'hosts-switch': ['net', -24],
  'color-compare': ['design', 0],
  'screenshot': ['design', 16],
  'ai-chat': ['ai', 0],
  'ai-portal': ['ai', 18],
  'flip-clock': ['widget', 0],
  'lunar-calendar': ['widget', 14],
  'weather': ['widget', -14],
  'stock-ticker': ['widget', 26],
  'desktop-pet': ['widget', -24],
};

/**
 * 获取插件图标色相
 * @param pluginId 插件 ID；未知 / 为空时返回中性蓝
 */
export function getPluginHue(pluginId?: string | null): number {
  const meta = pluginId ? PLUGIN_HUE_META[pluginId] : undefined;
  if (!meta)
    return DEFAULT_PLUGIN_HUE;
  return CATEGORY_HUE[meta[0]] + meta[1];
}
