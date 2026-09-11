// @author ixxxxoooo
// 截图冻结编辑层 — 原位 1:1 渲染、导出（复制/保存/钉住）与键盘快捷键

import type { Ref } from 'vue';
import type { useScreenshotCanvas } from './useScreenshotCanvas';
import type { useScreenshotShapes } from './useScreenshotShapes';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePreparedWindow } from '@/composables/usePreparedWindow';
import { fasty, storeImageBlob } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

type CanvasApi = ReturnType<typeof useScreenshotCanvas>;
type ShapesApi = ReturnType<typeof useScreenshotShapes>;

export interface UseScreenshotOverlayHostOptions {
  editFilePath: Ref<string>
  editImage: Ref<HTMLImageElement | null>
  imgW: Ref<number>
  imgH: Ref<number>
  dpr: Ref<number>
  isSaving: Ref<boolean>
  copiedField: Ref<string>
  shapes: ShapesApi
  canvas: CanvasApi
  canvasRef: Ref<HTMLCanvasElement | null>
  showCopied: (field: string) => void
}

/**
 * 冻结编辑层宿主 composable
 * 负责图片加载（原位 1:1）、复制/保存/钉住与键盘快捷键
 */
export function useScreenshotOverlayHost(options: UseScreenshotOverlayHostOptions) {
  const { editFilePath, editImage, imgW, imgH, dpr, isSaving, shapes, canvas, canvasRef, showCopied } = options;

  const { t } = useI18n();
  const presentation = usePreparedWindow();
  let isPinning = false;

  async function closeOverlay(): Promise<void> {
    try {
      await getCurrentWebviewWindow().destroy();
    }
    catch (e: unknown) {
      logger.debug('screenshot-overlay', '销毁冻结编辑层失败，降级 window.close', e);
      window.close();
    }
  }

  async function pinInPlace(): Promise<void> {
    if (isPinning || !canvasRef.value || !editImage.value)
      return;
    isPinning = true;
    try {
      const path = await exportedImagePath();
      presentation.signal.throwIfAborted();
      const rect = canvasRef.value.getBoundingClientRect();
      const id = await fasty.pinImage({
        path,
        anchor: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      });
      if (presentation.signal.aborted) {
        await fasty.closeImagePin(id);
        return;
      }
      await closeOverlay();
    }
    catch (e) {
      logger.error('screenshot-overlay', '钉住失败', e);
    }
    finally {
      isPinning = false;
    }
  }

  async function openOverlay(filePath: string): Promise<void> {
    editFilePath.value = filePath;
    try {
      const img = new Image();
      img.src = convertFileSrc(filePath);
      await img.decode();
      presentation.signal.throwIfAborted();
      dpr.value = await getCurrentWebviewWindow().scaleFactor();
      editImage.value = img;
      imgW.value = img.naturalWidth;
      imgH.value = img.naturalHeight;
      // 原位冻结：画布 1:1 渲染，不做容器适配缩放
      canvas.fitScale.value = 1;
      canvas.view.scale = 1;
      canvas.view.offsetX = 0;
      canvas.view.offsetY = 0;
      shapes.resetShapes();
      canvas.flushCanvas();
      await presentation.present();
    }
    catch (e: unknown) {
      await presentation.fail(e);
    }
  }

  async function exportedImagePath(): Promise<string> {
    if (!shapes.shapes.value.length)
      return editFilePath.value;
    return storeImageBlob(await shapes.exportImageBlob());
  }

  async function copyToClipboard(): Promise<void> {
    try {
      await fasty.image.copyFile(await exportedImagePath());
      showCopied('copy');
    }
    catch (e) {
      logger.error('screenshot-overlay', '复制失败', e);
    }
  }

  async function saveFile(): Promise<void> {
    isSaving.value = true;
    try {
      const r = await invoke<string | null>('show_save_dialog', {
        options: { title: t('screenshotEditor.saveDialogTitle'), defaultPath: editFilePath.value },
      });
      if (r) {
        await fasty.image.saveFile(await exportedImagePath(), r);
        showCopied('save');
      }
    }
    catch (e) {
      logger.error('screenshot-overlay', '保存失败', e);
    }
    finally {
      isSaving.value = false;
    }
  }

  function handleUndo(): void {
    shapes.undo();
    canvas.redrawCanvas();
  }

  function handleRedo(): void {
    shapes.redo();
    canvas.redrawCanvas();
  }

  function handleClearAll(): void {
    shapes.clearAll();
    canvas.redrawCanvas();
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      void closeOverlay();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
      e.preventDefault();
      void closeOverlay();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault();
      e.shiftKey ? handleRedo() : handleUndo();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'c')
      void copyToClipboard();
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      void saveFile();
    }
  }

  function setupLifecycle(openFromRoute?: string): void {
    onMounted(() => {
      document.addEventListener('keydown', onKeyDown);
      if (openFromRoute)
        void openOverlay(openFromRoute);
    });

    onUnmounted(() => {
      document.removeEventListener('keydown', onKeyDown);
    });
  }

  return {
    loadFailed: presentation.loadFailed,
    closeOverlay,
    pinInPlace,
    openOverlay,
    copyToClipboard,
    saveFile,
    handleUndo,
    handleRedo,
    handleClearAll,
    setupLifecycle,
  };
}
