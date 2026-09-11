<!-- @author ixxxxoooo -->
<!-- 截图全屏选择层 — 冻结画面 + 拖选框选，完成后原位打开冻结编辑层 -->
<script setup lang="ts">
import type { CaptureResult } from '../../../plugins/screenshot/types';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue';
import { useRoute } from 'vue-router';
import { usePreparedWindow } from '@/composables/usePreparedWindow';
import { logger } from '@/utils/logger';
import { waitForPreparedWindow } from '@/utils/windowPresentation';
import { computeCropRegion } from './screenshotSelectUtils';

const route = useRoute();
const presentation = usePreparedWindow();

const q = route.query;
const fullPath = typeof q.file === 'string' ? q.file : '';
const monX = Number(q.x) || 0;
const monY = Number(q.y) || 0;
const imgW = Number(q.w) || 0;
const imgH = Number(q.h) || 0;

const image = shallowRef<HTMLImageElement | null>(null);
const sel = reactive({ x1: 0, y1: 0, x2: 0, y2: 0 });
const dragging = ref(false);
const finalizing = ref(false);
const closing = ref(false);
const hasSelection = ref(false);

/** 当前选区（逻辑像素，已排序） */
const rect = computed(() => {
  const l = Math.min(sel.x1, sel.x2);
  const r = Math.max(sel.x1, sel.x2);
  const t0 = Math.min(sel.y1, sel.y2);
  const b = Math.max(sel.y1, sel.y2);
  return { l, r, t: t0, b, w: r - l, h: b - t0 };
});

/** 逻辑像素 → 物理像素缩放系数（基于实际图片/窗口尺寸，避免取整误差） */
function scaleFactor() {
  const nw = image.value?.naturalWidth ?? imgW;
  const nh = image.value?.naturalHeight ?? imgH;
  return { sx: nw / window.innerWidth, sy: nh / window.innerHeight };
}

/** 当前选区对应的物理像素尺寸（用于尺寸提示与裁切） */
const physicalSize = computed(() => {
  const { sx, sy } = scaleFactor();
  return { w: Math.round(rect.value.w * sx), h: Math.round(rect.value.h * sy) };
});

/** 视口尺寸（模板中使用，避免直接访问 window） */
const viewport = computed(() => ({ width: window.innerWidth, height: window.innerHeight }));

function onPointerDown(e: PointerEvent): void {
  if (finalizing.value || e.button !== 0)
    return;
  dragging.value = true;
  hasSelection.value = true;
  sel.x1 = e.clientX;
  sel.y1 = e.clientY;
  sel.x2 = e.clientX;
  sel.y2 = e.clientY;
  (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
}

function onPointerMove(e: PointerEvent): void {
  if (!dragging.value)
    return;
  sel.x2 = Math.max(0, Math.min(window.innerWidth, e.clientX));
  sel.y2 = Math.max(0, Math.min(window.innerHeight, e.clientY));
}

function onPointerUp(): void {
  if (!dragging.value)
    return;
  dragging.value = false;
  void finalizeSelection();
}

async function closeSelect(): Promise<void> {
  if (closing.value)
    return;
  closing.value = true;
  try {
    await getCurrentWebviewWindow().destroy();
  }
  catch (err: unknown) {
    logger.debug('screenshot-select', '销毁选择层窗口失败，降级 window.close', err);
    window.close();
  }
}

/** 完成框选：裁切选区 → 原位打开冻结编辑层 → 关闭选择层 */
async function finalizeSelection(): Promise<void> {
  const r = rect.value;
  if (finalizing.value || r.w < 3 || r.h < 3) {
    await closeSelect();
    return;
  }
  finalizing.value = true;
  const nw = image.value?.naturalWidth ?? imgW;
  const nh = image.value?.naturalHeight ?? imgH;
  const region = computeCropRegion({ l: r.l, t: r.t, w: r.w, h: r.h }, nw, nh, window.innerWidth, window.innerHeight);
  const { x, y, width, height } = region;
  try {
    const res = await invoke<CaptureResult>('crop_screenshot', {
      path: fullPath,
      x,
      y,
      width,
      height,
      pluginId: 'screenshot',
    });
    await waitForPreparedWindow(() =>
      invoke<string>('open_frozen_overlay', {
        path: res.path,
        x: monX + x,
        y: monY + y,
        width: res.width,
        height: res.height,
      }),
    );
    await getCurrentWebviewWindow().destroy();
  }
  catch (err: unknown) {
    logger.error('screenshot-select', '完成截图失败', err);
    await closeSelect();
  }
}

function onKeyDown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    void closeSelect();
  }
}

function onContextMenu(e: MouseEvent): void {
  e.preventDefault();
  void closeSelect();
}

onMounted(async () => {
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('contextmenu', onContextMenu);
  try {
    const img = new Image();
    img.src = convertFileSrc(fullPath);
    await img.decode();
    image.value = img;
    await presentation.present();
  }
  catch (err: unknown) {
    await presentation.fail(err);
  }
});

onUnmounted(() => {
  document.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('contextmenu', onContextMenu);
});
</script>

<template>
  <div
    class="ss-root"
    :class="{ dragging }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <img v-if="image" :src="convertFileSrc(fullPath)" class="ss-img" draggable="false" alt="">
    <div v-if="hasSelection" class="ss-mask">
      <div class="ss-shade" :style="{ top: '0', left: '0', right: '0', height: `${rect.t}px` }" />
      <div
        class="ss-shade"
        :style="{ top: `${rect.b}px`, left: '0', right: '0', height: `${viewport.height - rect.b}px` }"
      />
      <div class="ss-shade" :style="{ top: `${rect.t}px`, left: '0', width: `${rect.l}px`, height: `${rect.h}px` }" />
      <div
        class="ss-shade"
        :style="{ top: `${rect.t}px`, right: '0', width: `${viewport.width - rect.r}px`, height: `${rect.h}px` }"
      />
      <div
        class="ss-border"
        :style="{ left: `${rect.l}px`, top: `${rect.t}px`, width: `${rect.w}px`, height: `${rect.h}px` }"
      >
        <span class="ss-size">{{ physicalSize.w }} × {{ physicalSize.h }}</span>
      </div>
    </div>

    <div class="ss-hint top">
      <span v-if="!hasSelection">{{ $t('screenshotSelect.dragHint') }}</span>
      <span v-else>{{ $t('screenshotSelect.releaseHint') }}</span>
    </div>
    <div class="ss-hint bottom">
      {{ $t('screenshotSelect.cancelHint') }}
    </div>
  </div>
</template>

<style>
@import './ScreenshotSelect.css';
</style>
