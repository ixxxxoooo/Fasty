// @author ixxxxoooo
// OCR 文字块叠加层：选中、布局与定位计算

import type { OcrRecognitionApi } from './useOcrRecognition';
import type { OcrBlock } from '@/types';
import { ref } from 'vue';

export function useOcrBlocks(recognition: Pick<OcrRecognitionApi, 'blocks' | 'imageWidth' | 'imageHeight'>) {
  const { blocks, imageWidth, imageHeight } = recognition;

  /** 悬停的文字块索引 */
  const hoveredBlockIdx = ref(-1);
  /** 选中的文字块索引列表（多选复制） */
  const selectedBlocks = ref<Set<number>>(new Set());
  /** 图片预览区域的 DOM 引用 */
  const imageContainerRef = ref<HTMLDivElement | null>(null);
  /** 图片元素的 DOM 引用 */
  const imageRef = ref<HTMLImageElement | null>(null);
  /** 图片渲染尺寸（用于计算文字块叠加位置） */
  const renderedWidth = ref(0);
  const renderedHeight = ref(0);
  const offsetX = ref(0);
  const offsetY = ref(0);

  /** 选中文字块的合并文本 */
  function getSelectedText(fullText: string): string {
    if (selectedBlocks.value.size === 0)
      return fullText;
    return Array.from(selectedBlocks.value)
      .sort((a, b) => a - b)
      .map(i => blocks.value[i]?.text || '')
      .join('\n');
  }

  function resetBlockSelection(): void {
    selectedBlocks.value = new Set();
    hoveredBlockIdx.value = -1;
  }

  function toggleBlockSelection(idx: number): void {
    const s = new Set(selectedBlocks.value);
    if (s.has(idx))
      s.delete(idx);
    else s.add(idx);
    selectedBlocks.value = s;
  }

  function copyBlock(idx: number, copyText: (text?: string) => Promise<void>): void {
    const block = blocks.value[idx];
    if (block)
      void copyText(block.text);
  }

  function updateImageLayout(): void {
    const img = imageRef.value;
    const container = imageContainerRef.value;
    if (!img || !container)
      return;
    renderedWidth.value = img.clientWidth;
    renderedHeight.value = img.clientHeight;
    offsetX.value = (container.clientWidth - img.clientWidth) / 2;
    offsetY.value = (container.clientHeight - img.clientHeight) / 2;
  }

  /** 计算文字块在预览区域中的 CSS 定位 */
  function blockStyle(block: OcrBlock): Record<string, string> {
    if (!imageWidth.value || !imageHeight.value)
      return {};
    const scaleX = renderedWidth.value / imageWidth.value;
    const scaleY = renderedHeight.value / imageHeight.value;
    return {
      left: `${offsetX.value + block.x * scaleX}px`,
      top: `${offsetY.value + block.y * scaleY}px`,
      width: `${block.width * scaleX}px`,
      height: `${block.height * scaleY}px`,
    };
  }

  function clearBlocksOnReset(): void {
    selectedBlocks.value = new Set();
  }

  return {
    hoveredBlockIdx,
    selectedBlocks,
    imageContainerRef,
    imageRef,
    getSelectedText,
    resetBlockSelection,
    toggleBlockSelection,
    copyBlock,
    updateImageLayout,
    blockStyle,
    clearBlocksOnReset,
  };
}
