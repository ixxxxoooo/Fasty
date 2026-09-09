// @author ixxxxoooo
// OCR 插件生命周期：ResizeObserver、快捷命令与粘贴图片入口

import type { Ref } from 'vue';
import type { OcrRecognitionApi } from './useOcrRecognition';
import { onMounted, onUnmounted } from 'vue';
import { useRoute } from 'vue-router';

export interface UseOcrLifecycleOptions {
  initialCommand: Ref<string> | undefined
  recognition: OcrRecognitionApi
  imageContainerRef: Ref<HTMLDivElement | null>
  updateImageLayout: () => void
  resetBlockSelection: () => void
  clearCopyTimer: () => void
}

export function useOcrLifecycle(options: UseOcrLifecycleOptions) {
  const { initialCommand, recognition, imageContainerRef, updateImageLayout, clearCopyTimer } = options;

  const route = useRoute();
  let resizeObserver: ResizeObserver | null = null;

  onMounted(async () => {
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateImageLayout());
      if (imageContainerRef.value)
        resizeObserver.observe(imageContainerRef.value);
    }

    const cmd = initialCommand?.value;
    if (cmd === 'screenshot-ocr') {
      await recognition.captureAndRecognize();
    }
    else if (cmd === 'screenshot-ocr-copy') {
      await recognition.captureRecognizeAndCopy();
    }
    else if (route.query.matchType === 'img') {
      const cached = sessionStorage.getItem('fasty_pasted_image');
      if (cached) {
        sessionStorage.removeItem('fasty_pasted_image');
        const dataUrl = cached.startsWith('data:') ? cached : `data:image/png;base64,${cached}`;
        const rawBase64 = cached.startsWith('data:') ? cached.split(',')[1] : cached;
        recognition.imagePath.value = `base64:${rawBase64}`;
        recognition.imagePreviewSrc.value = dataUrl;
        const img = new Image();
        img.onload = () => {
          recognition.imageWidth.value = img.naturalWidth;
          recognition.imageHeight.value = img.naturalHeight;
        };
        img.src = dataUrl;
        await recognition.doRecognize();
      }
      else {
        await recognition.pasteAndRecognize();
      }
    }
  });

  onUnmounted(() => {
    resizeObserver?.disconnect();
    clearCopyTimer();
  });
}
