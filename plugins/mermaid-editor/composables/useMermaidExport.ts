// @author ixxxxoooo
// Mermaid 编辑器 — SVG / PNG 导出

import type { Ref } from 'vue';
import type { ComposerTranslation } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { blobToBase64, svgToPngBlob } from '../mermaidUtils';

export interface UseMermaidExportOptions {
  svgHtml: Ref<string>
  t: ComposerTranslation
  flashStatus: (msg: string) => void
}

export interface UseMermaidExportReturn {
  exportSvg: () => Promise<void>
  exportPng: () => Promise<void>
}

export function useMermaidExport(options: UseMermaidExportOptions): UseMermaidExportReturn {
  const { svgHtml, t, flashStatus } = options;

  /** 导出 SVG 文件 */
  async function exportSvg(): Promise<void> {
    if (!svgHtml.value) {
      flashStatus(t('mermaidEditor.needPreview'));
      return;
    }
    try {
      const path = await fasty.showSaveDialog({
        title: t('mermaidEditor.exportSvg'),
        defaultPath: `mermaid-${Date.now()}.svg`,
        filters: [{ name: 'SVG', extensions: ['svg'] }],
      });
      if (!path)
        return;
      await fasty.fs.writeFile(path, svgHtml.value);
      flashStatus(t('mermaidEditor.exported'));
    }
    catch (e) {
      logger.error('mermaid', '导出 SVG 失败', e);
      flashStatus(t('mermaidEditor.exportFailed'));
    }
  }

  /** 导出 PNG 文件 */
  async function exportPng(): Promise<void> {
    if (!svgHtml.value) {
      flashStatus(t('mermaidEditor.needPreview'));
      return;
    }
    try {
      const blob = await svgToPngBlob(svgHtml.value, 2);
      const b64 = await blobToBase64(blob);
      const path = await fasty.showSaveDialog({
        title: t('mermaidEditor.exportPng'),
        defaultPath: `mermaid-${Date.now()}.png`,
        filters: [{ name: 'PNG', extensions: ['png'] }],
      });
      if (!path)
        return;
      await fasty.fs.writeBinary(path, b64);
      flashStatus(t('mermaidEditor.exported'));
    }
    catch (e) {
      logger.error('mermaid', '导出 PNG 失败', e);
      flashStatus(t('mermaidEditor.exportFailed'));
    }
  }

  return {
    exportSvg,
    exportPng,
  };
}
