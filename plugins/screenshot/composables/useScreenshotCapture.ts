// @author ixxxxoooo
// 截图捕获、原地标注（重新编辑）与钉住操作

import type { CaptureResult, ScreenshotRecord } from '../types';
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { getCurrent } from '@/composables/usePluginWindow';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

export interface UseScreenshotCaptureOptions {
  loadHistory: () => Promise<void>
}

export function useScreenshotCapture(options: UseScreenshotCaptureOptions) {
  const { loadHistory } = options;
  const { t } = useI18n();
  const isCapturing = ref(false);
  /** 一次性动作反馈（转 JPG 等静默完成的操作要让用户看见结果） */
  const feedback = ref('');
  let feedbackTimer: ReturnType<typeof setTimeout> | null = null;

  function showFeedback(message: string): void {
    feedback.value = message;
    if (feedbackTimer)
      clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      feedback.value = '';
      feedbackTimer = null;
    }, 2000);
  }
  /** 原地标注进行中（遮罩占用期间禁用重复进入） */
  const isAnnotating = ref(false);

  async function doCapture(mode: 'area' | 'fullscreen' | 'window'): Promise<void> {
    if (isCapturing.value)
      return;
    isCapturing.value = true;
    try {
      const win = getCurrent();
      await win.hide();
      // 等待窗口真正不可见（最多 500ms），避免固定延迟竞态
      const deadline = Date.now() + 500;
      while (Date.now() < deadline) {
        const visible = await win.isVisible().catch(() => false);
        if (!visible)
          break;
        await new Promise(r => setTimeout(r, 16));
      }

      const capture
        = mode === 'area'
          ? fasty.screenshot.captureArea
          : mode === 'fullscreen'
            ? fasty.screenshot.captureFullscreen
            : fasty.screenshot.captureWindow;
      // present: 立即复制 + Quick Access 浮层（空格/点击再进编辑器）
      (await capture(true)) as CaptureResult;
      await loadHistory();
    }
    catch (e: unknown) {
      if (!String(e).includes('取消'))
        logger.error('screenshot', `${mode}截图失败`, e);
      try {
        await getCurrent().show();
      }
      catch (restoreErr) {
        logger.warn('screenshot', '恢复窗口显示失败', restoreErr);
      }
    }
    finally {
      isCapturing.value = false;
    }
  }

  /**
   * 回到原地标注重新编辑历史截图
   * 遮罩直接铺在图片上，确认后产物覆盖原文件，随后刷新历史缩略图。
   */
  async function annotateRecord(record: ScreenshotRecord): Promise<void> {
    if (isAnnotating.value)
      return;
    isAnnotating.value = true;
    try {
      const win = getCurrent();
      await win.hide();
      const produced = (await fasty.screenshot.annotateImage(record.path, record.path)) as string | null;
      if (produced) {
        logger.info('screenshot', `原地标注完成: ${produced}`);
        await loadHistory();
      }
    }
    catch (e) {
      logger.error('screenshot', '原地标注失败', e);
    }
    finally {
      isAnnotating.value = false;
      try {
        await getCurrent().show();
      }
      catch (restoreErr) {
        logger.warn('screenshot', '恢复窗口显示失败', restoreErr);
      }
    }
  }

  /** 钉住历史中的截图到桌面 */
  async function pinRecord(record: ScreenshotRecord): Promise<void> {
    try {
      await fasty.pinImage({ path: record.path });
    }
    catch (e) {
      logger.error('screenshot', '钉住失败', e);
    }
  }

  /** 图片格式转换 — 另存为指定格式 */
  async function convertScreenshot(record: ScreenshotRecord, format: string): Promise<void> {
    try {
      const ext = format.toLowerCase();
      const outPath = record.path.replace(/\.[^.]+$/, `.${ext}`);
      await fasty.image.convert(record.path, outPath);
      logger.info('screenshot', `格式转换完成: ${outPath}`);
      showFeedback(t('screenshot.saveSuccess'));
      await loadHistory();
    }
    catch (e) {
      logger.error('screenshot', '格式转换失败', e);
    }
  }

  return {
    isCapturing,
    isAnnotating,
    feedback,
    doCapture,
    annotateRecord,
    pinRecord,
    convertScreenshot,
  };
}
