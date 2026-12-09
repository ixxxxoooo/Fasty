// @author ixxxxoooo
// 截图编辑器 — 窗口管理、导出与键盘快捷键

import type { Ref } from 'vue';
import type { useScreenshotCanvas } from './useScreenshotCanvas';
import type { useScreenshotShapes } from './useScreenshotShapes';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { nextTick, onMounted, onUnmounted, ref } from 'vue';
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
  /** 导出时一并烘焙的译文覆盖块 */
  getTranslatePatches?: () => import('../screenshotTranslateUtils').TranslatePatch[]
  /** 从 Quick Access 空格进入：无操作再按空格可缩回浮层 */
  fromOverlay?: Ref<boolean>
}

/**
 * 通过 fetch + blob URL 加载本地图，避免 asset 协议直链污染 canvas，
 * 否则有标注时 toBlob / 钉图导出必然失败。
 */
async function loadEditableImage(filePath: string): Promise<{ img: HTMLImageElement, objectUrl: string }> {
  const assetUrl = convertFileSrc(filePath);
  const response = await fetch(assetUrl);
  if (!response.ok)
    throw new Error(`Failed to fetch image: ${response.status}`);
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image decode failed'));
      img.src = objectUrl;
    });
  }
  catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
  return { img, objectUrl };
}

/**
 * 宿主层 composable
 * 负责窗口尺寸、图片加载、钉住、复制保存与键盘快捷键
 */
export function useScreenshotEditorHost(options: UseScreenshotEditorHostOptions) {
  const {
    editFilePath,
    editImage,
    imgW,
    imgH,
    dpr,
    isSaving,
    shapes,
    canvas,
    canvasRef,
    wrapRef,
    showCopied,
    getTranslatePatches,
    fromOverlay,
  } = options;

  const { t } = useI18n();
  const presentation = usePreparedWindow();
  let isPinning = false;
  let isCropping = false;
  let resizeObserver: ResizeObserver | null = null;
  let editObjectUrl: string | null = null;
  let collapsingToOverlay = false;
  const hasInteracted = ref(false);

  function markInteracted() {
    if (hasInteracted.value)
      return;
    hasInteracted.value = true;
    if (fromOverlay?.value) {
      void invoke('clear_screenshot_overlay_collapse').catch((e: unknown) => {
        logger.debug('screenshot-editor', '清除浮层缩回会话失败', e);
      });
    }
  }

  function revokeEditObjectUrl() {
    if (editObjectUrl) {
      URL.revokeObjectURL(editObjectUrl);
      editObjectUrl = null;
    }
  }

  async function closeEditor() {
    if (!collapsingToOverlay && fromOverlay?.value) {
      void invoke('clear_screenshot_overlay_collapse').catch((e: unknown) => {
        logger.debug('screenshot-editor', '关闭时清除浮层缩回会话失败', e);
      });
    }
    try {
      await getCurrentWebviewWindow().close();
    }
    catch (e: unknown) {
      logger.debug('screenshot-editor', '关闭编辑器窗口失败，降级 window.close', e);
      window.close();
    }
  }

  async function collapseToOverlay() {
    if (!fromOverlay?.value || hasInteracted.value || collapsingToOverlay) {
      logger.info('screenshot-editor', '跳过缩回浮层', {
        fromOverlay: fromOverlay?.value,
        hasInteracted: hasInteracted.value,
        collapsingToOverlay,
      });
      return;
    }
    collapsingToOverlay = true;
    logger.info('screenshot-editor', '开始缩回浮层');
    try {
      await invoke('collapse_screenshot_editor_to_overlay');
      logger.info('screenshot-editor', '缩回浮层成功');
    }
    catch (e: unknown) {
      collapsingToOverlay = false;
      logger.warn('screenshot-editor', '缩回 Quick Access 失败', e);
    }
  }

  async function pinInPlace() {
    if (isPinning || !canvasRef.value || !editImage.value)
      return;
    markInteracted();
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
      revokeEditObjectUrl();
      const loaded = await loadEditableImage(filePath);
      editObjectUrl = loaded.objectUrl;
      presentation.signal.throwIfAborted();
      dpr.value = await getCurrentWebviewWindow().scaleFactor();
      editImage.value = loaded.img;
      imgW.value = loaded.img.naturalWidth;
      imgH.value = loaded.img.naturalHeight;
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
      revokeEditObjectUrl();
      await presentation.fail(e);
    }
  }

  async function applyCrop(rect: { x: number, y: number, width: number, height: number }): Promise<void> {
    if (isCropping || !editImage.value)
      return;
    markInteracted();
    isCropping = true;
    try {
      const patches = getTranslatePatches?.() ?? [];
      const fullBlob = await shapes.exportImageBlob(patches);
      const fullUrl = URL.createObjectURL(fullBlob);
      let fullImg: HTMLImageElement;
      try {
        fullImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('Crop source decode failed'));
          img.src = fullUrl;
        });
      }
      finally {
        URL.revokeObjectURL(fullUrl);
      }

      const c = document.createElement('canvas');
      c.width = rect.width;
      c.height = rect.height;
      const ctx = c.getContext('2d');
      if (!ctx)
        throw new Error('Crop canvas unavailable');
      ctx.drawImage(fullImg, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);

      const croppedBlob = await new Promise<Blob>((resolve, reject) => {
        c.toBlob((blob) => {
          if (blob && blob.size > 0)
            resolve(blob);
          else reject(new Error('Crop encode failed'));
        }, 'image/png');
      });

      // 写入新文件路径，触发 OCR/翻译 watch 清理，并作为后续保存默认路径
      const newPath = await storeImageBlob(croppedBlob);
      revokeEditObjectUrl();
      const loaded = await loadEditableImage(newPath);
      editObjectUrl = loaded.objectUrl;
      editFilePath.value = newPath;
      editImage.value = loaded.img;
      imgW.value = loaded.img.naturalWidth;
      imgH.value = loaded.img.naturalHeight;
      shapes.resetShapes();
      shapes.currentTool.value = 'select';
      await nextTick();
      canvas.initFitScale();
      canvas.view.scale = 1;
      canvas.view.offsetX = 0;
      canvas.view.offsetY = 0;
      canvas.flushCanvas();
      logger.info('screenshot-editor', `裁剪完成 ${rect.width}x${rect.height}`);
    }
    catch (e: unknown) {
      logger.error('screenshot-editor', '裁剪失败', e);
    }
    finally {
      isCropping = false;
    }
  }

  function handleUndo() {
    markInteracted();
    shapes.undo();
    canvas.redrawCanvas();
  }

  function handleRedo() {
    markInteracted();
    shapes.redo();
    canvas.redrawCanvas();
  }

  function handleClearAll() {
    markInteracted();
    shapes.clearAll();
    canvas.redrawCanvas();
  }

  async function exportedImagePath(): Promise<string> {
    const patches = getTranslatePatches?.() ?? [];
    if (!shapes.shapes.value.length && !patches.length)
      return editFilePath.value;
    const blob = await shapes.exportImageBlob(patches);
    if (!blob || blob.size <= 0)
      throw new Error('Annotated image export produced an empty blob');
    return storeImageBlob(blob);
  }

  async function copyToClipboard() {
    markInteracted();
    try {
      await fasty.image.copyFile(await exportedImagePath());
      showCopied('copy');
    }
    catch (e) {
      logger.error('editor', '复制失败', e);
    }
  }

  async function saveFile() {
    markInteracted();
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
      // 从浮层进入且尚未操作：再按空格缩回 Quick Access
      if (fromOverlay?.value && !hasInteracted.value && !canvas.textInputVisible.value) {
        e.preventDefault();
        logger.info('screenshot-editor', '空格缩回浮层', {
          fromOverlay: fromOverlay.value,
          hasInteracted: hasInteracted.value,
        });
        void collapseToOverlay();
        return;
      }
      canvas.spaceDown.value = true;
      e.preventDefault();
    }
    if (e.key === 'Escape') {
      if (canvas.textInputVisible.value) {
        canvas.textInputVisible.value = false;
      }
      else if (canvas.cancelCropDraft()) {
        // 裁剪框选中：Esc 仅取消选区
      }
      else {
        void closeEditor();
      }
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

  let unlistenScaleChanged: (() => void) | null = null;

  /** 窗口跨显示器（DPR 变化）时同步 dpr 并重算适配，避免画布按旧 DPR 渲染而发糊/错位 */
  async function watchScaleFactor(): Promise<void> {
    try {
      unlistenScaleChanged = await getCurrentWebviewWindow().onScaleChanged(({ payload }) => {
        dpr.value = payload.scaleFactor;
        canvas.initFitScale();
        canvas.redrawCanvas();
      });
    }
    catch (e: unknown) {
      logger.warn('screenshot-editor', '监听缩放因子变化失败', e);
    }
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

      await watchScaleFactor();

      if (openFromRoute)
        await openEditor(openFromRoute);
    });

    onUnmounted(() => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
      if (resizeObserver)
        resizeObserver.disconnect();
      unlistenScaleChanged?.();
      unlistenScaleChanged = null;
      revokeEditObjectUrl();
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
    copyToClipboard,
    saveFile,
    applyCrop,
    setupLifecycle,
    markInteracted,
    hasInteracted,
  };
}
