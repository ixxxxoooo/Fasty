// @author ixxxxoooo
// 截图编辑器 — 窗口管理、导出与键盘快捷键

import type { Ref } from 'vue';
import type { useScreenshotCanvas } from './useScreenshotCanvas';
import type { useScreenshotShapes } from './useScreenshotShapes';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow, WebviewWindow } from '@tauri-apps/api/webviewWindow';
import { nextTick, onMounted, onUnmounted } from 'vue';
import { useI18n } from 'vue-i18n';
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
    try {
      if (!canvasRef.value)
        return;

      const dataUrl = shapes.getCanvasDataUrl();
      const canvasRect = canvasRef.value.getBoundingClientRect();
      const win = getCurrentWebviewWindow();
      const sf = await win.scaleFactor();
      const outerPos = await win.outerPosition();
      const winLogicalX = outerPos.x / sf;
      const winLogicalY = outerPos.y / sf;

      const pinId = `pin-${Date.now()}`;
      new WebviewWindow(pinId, {
        url: `/#/pin?type=image&content=${encodeURIComponent(dataUrl)}&w=${Math.round(canvasRect.width)}&h=${Math.round(canvasRect.height)}`,
        width: Math.round(canvasRect.width),
        height: Math.round(canvasRect.height),
        x: Math.round(winLogicalX + canvasRect.left),
        y: Math.round(winLogicalY + canvasRect.top),
        decorations: false,
        transparent: true,
        alwaysOnTop: true,
        shadow: true,
        resizable: true,
        skipTaskbar: true,
      });

      await new Promise(r => setTimeout(r, 200));
      await closeEditor();
    }
    catch (e) {
      logger.error('screenshot-editor', '钉住失败', e);
    }
  }

  async function adjustWindowSize() {
    try {
      const { LogicalSize } = await import('@tauri-apps/api/dpi');
      const win = getCurrentWebviewWindow();
      const sf = await win.scaleFactor();
      dpr.value = sf || window.devicePixelRatio || 2;

      const bW = imgW.value / dpr.value;
      const bH = imgH.value / dpr.value;
      const MIN_W = 720;
      const MIN_H = 360;
      const CHROME_W = 24;
      const CHROME_H = 88;
      const sw = window.screen.availWidth || window.screen.width;
      const sh = window.screen.availHeight || window.screen.height;
      const targetW = Math.round(Math.min(sw * 0.92, Math.max(MIN_W, bW + CHROME_W)));
      const targetH = Math.round(Math.min(sh * 0.9, Math.max(MIN_H, bH + CHROME_H)));

      await win.setMinSize(new LogicalSize(MIN_W, MIN_H));
      const curSize = await win.innerSize();
      const curLogicalW = Math.round(curSize.width / sf);
      const curLogicalH = Math.round(curSize.height / sf);

      if (Math.abs(curLogicalW - targetW) > 10 || Math.abs(curLogicalH - targetH) > 10) {
        await win.setSize(new LogicalSize(targetW, targetH));
        await win.center();
      }
    }
    catch (e) {
      logger.warn('screenshot-editor', '设置窗口尺寸失败', e);
    }
  }

  async function openEditor(filePath: string) {
    editFilePath.value = filePath;
    try {
      const dataUrl = await invoke<string>('read_image_as_base64', { path: filePath });
      dpr.value = window.devicePixelRatio || 2;

      const img = new Image();
      img.onload = async () => {
        editImage.value = img;
        imgW.value = img.naturalWidth || img.width;
        imgH.value = img.naturalHeight || img.height;
        await adjustWindowSize();
        canvas.initFitScale();
        canvas.view.scale = 1;
        canvas.view.offsetX = 0;
        canvas.view.offsetY = 0;
        shapes.resetShapes();
        showCopied('copy');
        nextTick(() => canvas.redrawCanvas());
      };
      img.onerror = () => logger.error('screenshot-editor', '图片解码失败', filePath);
      img.src = dataUrl;
    }
    catch (e) {
      logger.error('screenshot-editor', '加载截图失败', e);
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

  async function copyToClipboard() {
    try {
      await invoke('copy_image_to_clipboard', { data: shapes.getCanvasDataUrl() });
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
        await invoke('save_base64_image', { data: shapes.getCanvasDataUrl(), path: r });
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
      window.addEventListener('resize', canvas.onWindowResize);

      if (wrapRef.value) {
        resizeObserver = new ResizeObserver(() => {
          canvas.initFitScale();
          nextTick(() => canvas.redrawCanvas());
        });
        resizeObserver.observe(wrapRef.value);
      }

      if (openFromRoute)
        await openEditor(decodeURIComponent(openFromRoute));
    });

    onUnmounted(() => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', canvas.onWindowResize);
      if (resizeObserver)
        resizeObserver.disconnect();
    });
  }

  return {
    closeEditor,
    pinInPlace,
    openEditor,
    handleUndo,
    handleRedo,
    handleClearAll,
    copyToClipboard,
    saveFile,
    setupLifecycle,
  };
}
