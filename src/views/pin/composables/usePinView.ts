// @author ixxxxoooo
// 钉住浮窗 — 内容解析、OCR、滚轮缩放与生命周期

import type { OcrBlock } from '@/types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { usePreparedWindow } from '@/composables/usePreparedWindow';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { waitForPreparedWindow } from '@/utils/windowPresentation';

export function usePinView() {
  const route = useRoute();
  const { t } = useI18n();
  const presentation = usePreparedWindow();

  const content = ref('');
  const contentType = ref('text');
  const hovered = ref(false);
  const pinImgRef = ref<HTMLImageElement | null>(null);
  /** 图片原始像素尺寸（用于 OCR 高亮百分比定位） */
  const imgNatural = ref({ w: 0, h: 0 });

  /** OCR 识别进行中（用文字状态提示，不用转圈） */
  const isOcrBusy = ref(false);
  /** 识别结果浮层是否显示 */
  const showOcrPanel = ref(false);
  /** 识别出的全部文本 */
  const ocrText = ref('');
  /** 识别出的文字块（含像素坐标，用于图上高亮） */
  const ocrBlocks = ref<OcrBlock[]>([]);
  /** 当前高亮选中的文字块索引列表（支持多选） */
  const ocrSelected = ref<number[]>([]);
  /** 复制反馈 */
  const ocrCopied = ref(false);
  let ocrCopiedTimer: ReturnType<typeof setTimeout> | null = null;

  /** 重新编辑进行中 */
  const isReEditBusy = ref(false);

  /** 滚轮缩放基准尺寸与当前比例 */
  let baseW = 0;
  let baseH = 0;
  let currentScale = 1;

  const isImage = computed(() => {
    if (contentType.value === 'image')
      return true;
    const c = content.value.trim();
    return c.startsWith('data:image/') || /^https?:\/\/.+\.(?:png|jpg|jpeg|gif|webp|svg|bmp|ico)(?:\?.*)?$/i.test(c);
  });

  /** 图片展示地址：落盘路径走 asset 协议 */
  const imageSrc = computed(() => {
    const c = content.value.trim();
    if (c.startsWith('data:image/') || c.startsWith('http'))
      return c;
    if (c.startsWith('/'))
      return convertFileSrc(c);
    return c;
  });

  const isFile = computed(() => {
    if (contentType.value === 'image')
      return false;
    if (contentType.value === 'file')
      return true;
    const c = content.value.trim();
    return c.startsWith('/') && !c.includes('\n') && c.length < 500;
  });

  /** 是否可「重新编辑」：仅支持本地可落盘的图片（data URL 或本地路径），http 在线图不支持 */
  const canReEdit = computed(() => {
    const c = content.value.trim();
    return c.startsWith('data:image/') || c.startsWith('/');
  });

  async function closePin(): Promise<void> {
    try {
      await getCurrentWebviewWindow().destroy();
    }
    catch (e: unknown) {
      logger.debug('pin', '销毁钉住窗口失败，降级 window.close', e);
      window.close();
    }
  }

  /** 读取图片原始像素尺寸（供 OCR 高亮百分比定位） */
  async function readImageSize(): Promise<void> {
    const el = pinImgRef.value;
    if (!el)
      return;
    try {
      await el.decode();
      imgNatural.value = { w: el.naturalWidth, h: el.naturalHeight };
      await presentation.present();
    }
    catch (error: unknown) {
      await presentation.fail(error);
    }
  }

  /**
   * 回到截图编辑器重新编辑当前钉住图片
   * data URL → 先写入系统临时目录生成 PNG → 用截图编辑器打开；本地路径直接打开
   */
  async function reEditImage(): Promise<void> {
    if (!canReEdit.value || isReEditBusy.value)
      return;
    isReEditBusy.value = true;
    try {
      const c = content.value.trim();
      let filePath: string;
      if (c.startsWith('data:image/')) {
        const tempDir = await invoke<string>('get_path', { name: 'temp' });
        filePath = `${tempDir.replace(/\/$/, '')}/fasty-pin-${Date.now()}.png`;
        await invoke('save_base64_image', { data: c, path: filePath });
      }
      else {
        filePath = c;
      }
      await waitForPreparedWindow(
        () =>
          invoke<string>('open_screenshot_editor', {
            path: filePath,
            width: imgNatural.value.w,
            height: imgNatural.value.h,
          }),
        presentation.signal,
      );
      // 打开编辑器后关闭当前钉住浮窗（进入编辑态，原图不再悬停）
      await closePin();
    }
    catch (e) {
      logger.error('pin', '重新编辑图片失败', e);
    }
    finally {
      isReEditBusy.value = false;
    }
  }

  /** 构造 OCR 输入：base64 data URL → base64: 前缀；落盘路径原样传 */
  function ocrInput(): string {
    const c = content.value.trim();
    if (c.startsWith('data:image/')) {
      return `base64:${c.slice(c.indexOf(',') + 1)}`;
    }
    if (c.startsWith('/'))
      return c;
    return c;
  }

  /** 对当前钉住的图片执行 OCR 文字识别 */
  async function runOcr(): Promise<void> {
    if (isOcrBusy.value || !isImage.value)
      return;
    isOcrBusy.value = true;
    showOcrPanel.value = true;
    ocrText.value = '';
    ocrBlocks.value = [];
    ocrSelected.value = [];
    try {
      const result = await fasty.ocr.recognize(ocrInput(), ['zh-Hans', 'en']);
      if (presentation.signal.aborted)
        return;
      ocrText.value = result?.text || '';
      ocrBlocks.value = result?.blocks ?? [];
      if (!ocrText.value)
        logger.info('pin', 'OCR 未识别到文字');
    }
    catch (e) {
      if (presentation.signal.aborted)
        return;
      ocrText.value = t('ocr.operationFailed');
      logger.error('pin', 'OCR 识别失败', e);
    }
    finally {
      isOcrBusy.value = false;
    }
  }

  /** 复制指定 OCR 文本到剪贴板 */
  async function copyOcrText(text: string): Promise<void> {
    if (!text)
      return;
    try {
      await fasty.clipboard.write(text);
      ocrCopied.value = true;
      if (ocrCopiedTimer)
        clearTimeout(ocrCopiedTimer);
      ocrCopiedTimer = setTimeout(() => (ocrCopied.value = false), 1500);
    }
    catch (e) {
      logger.error('pin', '复制 OCR 文本失败', e);
    }
  }

  /**
   * 选中/取消选中 OCR 文字块并复制选中文本
   * 无修饰键：单选；Shift/Cmd/Ctrl：多选（再次点击取消该块）
   */
  function toggleOcrSelect(i: number, event?: MouseEvent): void {
    const multi = event?.shiftKey || event?.metaKey || event?.ctrlKey || false;
    if (multi) {
      ocrSelected.value = ocrSelected.value.includes(i)
        ? ocrSelected.value.filter(x => x !== i)
        : [...ocrSelected.value, i];
    }
    else {
      ocrSelected.value = [i];
    }
    copySelectedOcr();
  }

  /** 复制所有选中文字块的文本（按块顺序拼接） */
  function copySelectedOcr(): void {
    const text = ocrSelected.value
      .map(idx => ocrBlocks.value[idx]?.text)
      .filter(Boolean)
      .join('\n');
    if (text)
      void copyOcrText(text);
  }

  /** 滚轮缩放 — 等比缩放窗口大小 */
  async function onWheel(e: WheelEvent): Promise<void> {
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.05 : 0.05;
    currentScale = Math.max(0.2, Math.min(5, currentScale + delta));
    const newW = Math.round(baseW * currentScale);
    const newH = Math.round(baseH * currentScale);
    try {
      const { LogicalSize } = await import('@tauri-apps/api/dpi');
      await getCurrentWebviewWindow().setSize(new LogicalSize(Math.max(60, newW), Math.max(40, newH)));
    }
    catch (e) {
      logger.warn('pin', '调整钉住窗口大小失败', e);
    }
  }

  function escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /** 从路由 query 解析钉住内容 */
  function initContentFromRoute(): void {
    const rawData = route.query.data;
    const rawType = route.query.type;
    const rawContent = route.query.content;
    const rawW = route.query.w;
    const rawH = route.query.h;

    if (typeof rawW === 'string' && parseInt(rawW))
      baseW = parseInt(rawW);
    if (typeof rawH === 'string' && parseInt(rawH))
      baseH = parseInt(rawH);

    if (typeof rawData === 'string' && rawData) {
      try {
        const parsed = JSON.parse(rawData) as { content: string, type: string };
        content.value = parsed.content || '';
        contentType.value = parsed.type || 'text';
      }
      catch (e: unknown) {
        logger.warn('pin', '解析路由 data 参数失败', e);
        content.value = '';
      }
    }
    else if (typeof rawContent === 'string' && rawContent) {
      content.value = rawContent;
      contentType.value = typeof rawType === 'string' ? rawType : 'text';
    }
  }

  /** 初始化窗口基准尺寸（路由未传时使用当前窗口大小） */
  async function initBaseSize(): Promise<void> {
    if (baseW && baseH)
      return;
    try {
      const win = getCurrentWebviewWindow();
      const size = await win.outerSize();
      const sf = await win.scaleFactor();
      baseW = size.width / sf;
      baseH = size.height / sf;
    }
    catch (e: unknown) {
      logger.debug('pin', '读取窗口尺寸失败，使用 viewport 兜底', e);
      baseW = window.innerWidth;
      baseH = window.innerHeight;
    }
  }

  /** 键盘快捷键：Esc / Cmd+W 关闭钉住窗口 */
  const handlePinKeydown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'w')) {
      e.preventDefault();
      void closePin();
    }
  };

  // 在首轮 render 前确定类型，避免图片先出现文本卡片背景。
  initContentFromRoute();
  onMounted(async () => {
    document.addEventListener('keydown', handlePinKeydown);
    try {
      await initBaseSize();
      if (!isImage.value)
        await presentation.present();
    }
    catch (error: unknown) {
      await presentation.fail(error);
    }
  });

  onUnmounted(() => {
    document.removeEventListener('keydown', handlePinKeydown);
    if (ocrCopiedTimer)
      clearTimeout(ocrCopiedTimer);
  });

  return {
    loadFailed: presentation.loadFailed,
    onImageError: () => presentation.fail(new Error('Image decoding failed')),
    content,
    hovered,
    pinImgRef,
    imgNatural,
    isOcrBusy,
    showOcrPanel,
    ocrText,
    ocrBlocks,
    ocrSelected,
    ocrCopied,
    isImage,
    imageSrc,
    isFile,
    canReEdit,
    closePin,
    readImageSize,
    reEditImage,
    runOcr,
    copyOcrText,
    toggleOcrSelect,
    onWheel,
    escapeHtml,
  };
}
