// @author ixxxxoooo
// 外部插件加载 — iframe srcdoc 内联资源与 postMessage 桥接

import type { ComputedRef, Ref } from 'vue';
import type { usePluginsStore } from '@/stores/plugins';
import { invoke } from '@tauri-apps/api/core';
import { computed, ref } from 'vue';
import { createPluginBridge } from '@/services/plugin-bridge';
import { getPluginBasePath } from '@/services/tauri';
import { logger } from '@/utils/logger';

type PluginsStore = ReturnType<typeof usePluginsStore>;
type PluginRecord = NonNullable<ReturnType<PluginsStore['plugins']['find']>>;

interface UseExternalPluginLoaderOptions {
  pluginId: ComputedRef<string>
  currentPlugin: ComputedRef<PluginRecord | undefined>
  buildPluginEnterPayload: () => Record<string, unknown>
  enterText: ComputedRef<string>
  handledEnterText: Ref<string>
}

export function useExternalPluginLoader(options: UseExternalPluginLoaderOptions) {
  const { pluginId, currentPlugin, buildPluginEnterPayload, enterText, handledEnterText } = options;

  /** 是否为第三方外部插件（main 不以 .vue 结尾，如 .html） */
  const isExternalPlugin = computed(() => {
    const plugin = currentPlugin.value;
    return !!(plugin && plugin.main && !plugin.main.endsWith('.vue'));
  });

  /** 外部插件 iframe 的 srcdoc HTML（注入 base 后） */
  const externalPluginError = ref(false);
  let generation = 0;
  const externalPluginHtml = ref<string | null>(null);

  /** 外部插件 iframe 引用 */
  const pluginIframeRef = ref<HTMLIFrameElement | null>(null);

  /** 外部插件桥接器清理函数 */
  let bridgeCleanup: (() => void) | null = null;

  function hasBridge(): boolean {
    return bridgeCleanup !== null;
  }

  function resetBridge(): void {
    if (bridgeCleanup) {
      bridgeCleanup();
      bridgeCleanup = null;
    }
  }

  function cleanupBridge(): void {
    generation++;
    resetBridge();
  }

  /**
   * 加载外部插件：将相对路径 CSS/JS 内联进 HTML，再用 srcdoc 渲染
   *
   * 根因：Tauri asset / srcdoc 场景下，相对路径资源经常无法正确解析，
   * 导致样式丢失（如字数统计巨型图标、指标区变成裸文本列表）。
   * 方案：宿主侧读取 CSS/JS，替换为 inline `<style>` / `<script>`，零外部依赖。
   */
  async function loadExternalPlugin(): Promise<void> {
    if (!isExternalPlugin.value || !currentPlugin.value?.main)
      return;

    const seq = ++generation;
    const id = pluginId.value;
    const main = currentPlugin.value.main;
    externalPluginError.value = false;
    try {
      const basePath = await getPluginBasePath(id);
      const entryPath = `${basePath}/${main}`;

      let html = await invoke<string>('read_file', { path: entryPath, pluginId: null });

      // 将 <link rel="stylesheet" href="xxx.css"> 替换为内联 style
      const linkRe = /<link\b[^>]*\srel=["']stylesheet["'][^>]*>/gi;
      const linkMatches = [...html.matchAll(linkRe)];
      for (const m of linkMatches) {
        const tag = m[0];
        const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
        if (!hrefMatch)
          continue;
        const rel = hrefMatch[1];
        if (/^(?:https?:|data:|asset:|blob:)/i.test(rel))
          continue;
        try {
          const cssPath = `${basePath}/${rel.replace(/^\.\//, '')}`;
          const css = await invoke<string>('read_file', { path: cssPath, pluginId: null });
          html = html.replace(tag, `<style data-fasty-inlined="${rel}">\n${css}\n</style>`);
        }
        catch (err) {
          logger.warn('pluginView', `内联 CSS 失败: ${rel}`, err);
        }
      }

      // 将相对路径 script[src] 替换为内联脚本
      const scriptRe = /<script\b([^>]*)\ssrc=["']([^"']+)["']([^>]*)><\/script>/gi;
      const scriptMatches = [...html.matchAll(scriptRe)];
      // 从后往前替换，避免索引错位
      for (let i = scriptMatches.length - 1; i >= 0; i -= 1) {
        const m = scriptMatches[i];
        const full = m[0];
        const rel = m[2];
        if (/^(?:https?:|data:|asset:|blob:)/i.test(rel))
          continue;
        try {
          const jsPath = `${basePath}/${rel.replace(/^\.\//, '')}`;
          const js = await invoke<string>('read_file', { path: jsPath, pluginId: null });
          const attrs = `${m[1] || ''}${m[3] || ''}`.replace(/\s*src=["'][^"']+["']/i, '');
          const closeTag = '<' + '/script>';
          const openTag = '<' + `script data-fasty-inlined="${rel}"${attrs}>`;
          html = `${html.slice(0, m.index!)}${openTag}\n${js}\n${closeTag}${html.slice(m.index! + full.length)}`;
        }
        catch (err) {
          logger.warn('pluginView', `内联 JS 失败: ${rel}`, err);
        }
      }

      // SVG 尺寸兜底
      if (!html.includes('data-fasty-svg-fallback')) {
        html = html.replace(
          /<\/head>/i,
          `<style data-fasty-svg-fallback>svg{width:16px;height:16px;flex-shrink:0}.wc-btn svg,.wc-header-actions svg{width:13px;height:13px}</style></head>`,
        );
      }

      if (seq !== generation || id !== pluginId.value)
        return;
      externalPluginHtml.value = html;
      logger.info('pluginView', `加载外部插件: ${pluginId.value} → srcdoc(inlined assets)`);
    }
    catch (e) {
      if (seq !== generation || id !== pluginId.value)
        return;
      externalPluginError.value = true;
      logger.error('pluginView', `加载外部插件失败: ${pluginId.value}`, e);
      externalPluginHtml.value = null;
    }
  }

  /** iframe 加载完成后初始化桥接器 */
  function onIframeLoad(): void {
    if (!pluginIframeRef.value || !isExternalPlugin.value)
      return;

    // 清理之前的桥接器
    resetBridge();

    bridgeCleanup = createPluginBridge(pluginIframeRef.value, pluginId.value, buildPluginEnterPayload());
    // 记录本次已带入的文本，后续同插件再次带入新文本时据此重建
    handledEnterText.value = enterText.value;
    logger.info('pluginView', `桥接器已建立: ${pluginId.value}`);
  }

  return {
    isExternalPlugin,
    externalPluginHtml,
    externalPluginError,
    pluginIframeRef,
    loadExternalPlugin,
    onIframeLoad,
    hasBridge,
    resetBridge,
    cleanupBridge,
  };
}
