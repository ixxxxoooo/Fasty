// @author ixxxxoooo
// 截图编辑器 — 窗口管理、导出与键盘快捷键

import type { Ref } from 'vue';
import type { useScreenshotCanvas } from './useScreenshotCanvas';
import type { useScreenshotShapes } from './useScreenshotShapes';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { nextTick, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePreparedWindow } from '@/composables/usePreparedWindow';
import { fasty, storeImageBlob } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

type CanvasApi = ReturnType<typeof useScreenshotCanvas>;
type ShapesApi = ReturnType<typeof useScreenshotShapes>;

export interface UseScreenshotEditorHostOptions {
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
  wrapRef: Ref<HTMLDivElement | null>
  showCopied: (field: string) => void
}

/**
 * 宿主层 composable
 * 负责窗口尺寸、图片加载、钉住、复制保存与键盘快捷键
 */
export function useScreenshotEditorHost(options: UseScreenshotEditorHostOptions) {
  const { editFilePath, editImage, imgW, imgH, dpr, isSaving, shapes, canvas, canvasRef, wrapRef, showCopied }
    = options;

  const { t } = useI18n();
  const presentation = usePreparedWindow();
  let isPinning = false;
  let resizeObserver: ResizeObserver | null = null;

  async function closeEditor() {
    try {
      await getCurrentWebviewWindow().close();
    }
    catch (e: unknown) {
      logger.debug('screenshot-editor', '关闭编辑器窗口失败，降级 window.close', e);
      window.close();
    }
  }

  async function pinInPlace() {
    if (isPinning || !canvasRef.value || !editImage.value)
      return;
    isPinning = true;
    try {
      // 无标注直接使用原文件；有标注才异步编码一次。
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

      await closeEditor();
    }
    catch (e) {
      logger.error('screenshot-editor', '钉住失败', e);
    }
    finally {
      isPinning = false;
    }
  }

  async function openEditor(filePath: string): Promise<void> {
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
      // 尺寸与居中统一由 Rust 在隐藏状态下决定，前端不再二次改窗。
      await nextTick();
      canvas.initFitScale();
      canvas.view.scale = 1;
      canvas.view.offsetX = 0;
      canvas.view.offsetY = 0;
      shapes.resetShapes();
      await nextTick();
      canvas.flushCanvas();
      await presentation.present();
    }
    catch (e: unknown) {
      await presentation.fail(e);
    }
  }

  function handleUndo() {
    shapes.undo();
    canvas.redrawCanvas();
  }

  function handleRedo() {
    shapes.redo();
    canvas.redrawCanvas();
  }

  function handleClearAll() {
    shapes.clearAll();
    canvas.redrawCanvas();
  }

  function handleDelete() {
    shapes.deleteSelected();
    canvas.redrawCanvas();
  }

  function handleBringForward() {
    shapes.bringForward();
    canvas.redrawCanvas();
  }

  function handleSendBackward() {
    shapes.sendBackward();
    canvas.redrawCanvas();
  }

  async function exportedImagePath(): Promise<string> {
    if (!shapes.shapes.value.length)
      return editFilePath.value;
    return storeImageBlob(await shapes.exportImageBlob());
  }

  async function copyToClipboard() {
    try {
      await fasty.image.copyFile(await exportedImagePath());
      showCopied('copy');
    }
    catch (e) {
      logger.error('editor', '复制失败', e);
    }
  }

  async function saveFile() {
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
      logger.error('editor', '保存失败', e);
    }
    finally {
      isSaving.value = false;
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === ' ') {
      canvas.spaceDown.value = true;
      e.preventDefault();
    }
    if (e.key === 'Escape') {
      if (canvas.textInputVisible.value)
        canvas.textInputVisible.value = false;
      else void closeEditor();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
      e.preventDefault();
      void closeEditor();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault();
      e.shiftKey ? handleRedo() : handleUndo();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'c')
      void copyToClipboard();
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (canvas.textInputVisible.value)
        return;
      handleDelete();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      void saveFile();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === '0') {
      e.preventDefault();
      canvas.resetZoom();
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key === ' ')
      canvas.spaceDown.value = false;
  }

  function setupLifecycle(openFromRoute?: string) {
    onMounted(async () => {
      document.addEventListener('keydown', onKeyDown);
      document.addEventListener('keyup', onKeyUp);

      if (wrapRef.value) {
        resizeObserver = new ResizeObserver(() => {
          canvas.onWindowResize();
        });
        resizeObserver.observe(wrapRef.value);
      }

      if (openFromRoute)
        await openEditor(openFromRoute);
    });

    onUnmounted(() => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      if (resizeObserver)
        resizeObserver.disconnect();
    });
  }

  return {
    loadFailed: presentation.loadFailed,
    closeEditor,
    pinInPlace,
    openEditor,
    handleUndo,
    handleRedo,
    handleClearAll,
    handleDelete,
    handleBringForward,
    handleSendBackward,
    copyToClipboard,
    saveFile,
    setupLifecycle,
  };
}
