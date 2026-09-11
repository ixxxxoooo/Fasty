<!-- @author ixxxxoooo -->
<!-- 截图覆盖层 — 全屏暗化 + 框选 + 放大镜 + 十字线 + 吸附 + 窗口选窗 -->
<script setup lang="ts">
import type { WindowFrame } from './utils/captureUtils';
import { Check, Crosshair, Search, X } from 'lucide-vue-next';
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useCaptureOverlay } from './composables/useCaptureOverlay';
import { useCaptureSelection } from './composables/useCaptureSelection';

const route = useRoute();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const magnifierRef = ref<HTMLCanvasElement | null>(null);
const infoRef = ref<HTMLDivElement | null>(null);
const magX = ref(0);
const magY = ref(0);
const magVisible = ref(false);

const imgW = ref(0);
const imgH = ref(0);
const scaleFactor = ref(2);
const displayId = ref(0);
const frames = ref<WindowFrame[]>([]);
const capturePath = ref('');
const mode = ref<'area' | 'window'>('area');

const selection = useCaptureSelection({ imgW, imgH, scaleFactor, frames });
const overlay = useCaptureOverlay({
  selection,
  canvasRef,
  magnifierRef,
  infoRef,
  imgW,
  imgH,
  scaleFactor,
  displayId,
  frames,
  capturePath,
  mode,
});

// 解构到顶层以便模板自动解包
const { showCrosshair, showMagnifier, confirmHint, isConfirming } = overlay;

const sizeLabel = computed(() => {
  const r = selection.rect.value;
  if (!r || r.w < 1 || r.h < 1)
    return '';
  return `${Math.round(r.w)} × ${Math.round(r.h)} px`;
});

const cursorStyle = computed(() => {
  const hit = selection.cursorHandle();
  const map: Record<string, string> = {
    nw: 'nwse-resize',
    se: 'nwse-resize',
    ne: 'nesw-resize',
    sw: 'nesw-resize',
    n: 'ns-resize',
    s: 'ns-resize',
    e: 'ew-resize',
    w: 'ew-resize',
    move: 'move',
  };
  return hit ? (map[hit] ?? 'crosshair') : 'crosshair';
});

function onPointerMove(e: PointerEvent): void {
  magX.value = e.clientX + 16;
  magY.value = e.clientY + 16;
  magVisible.value = showMagnifier.value && !e.buttons;
  overlay.onPointerMove(e);
}

function toggleCrosshair(): void {
  showCrosshair.value = !showCrosshair.value;
  overlay.drawOverlay();
}

function toggleMagnifier(): void {
  showMagnifier.value = !showMagnifier.value;
  magVisible.value = showMagnifier.value;
  if (showMagnifier.value)
    overlay.updateMagnifier();
}

onMounted(() => {
  const file = route.query.file;
  const sf = Number(route.query.sf) || 2;
  const display = Number(route.query.displayId) || 0;
  const captureMode = String(route.query.mode || 'area');
  if (typeof file === 'string' && file)
    void overlay.setup(file, sf, display, captureMode);
});
</script>

<template>
  <div class="capture-root" :style="{ cursor: cursorStyle }">
    <canvas
      ref="canvasRef"
      class="capture-canvas"
      @pointerdown="overlay.onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="overlay.onPointerUp"
      @pointercancel="overlay.onPointerUp"
      @lostpointercapture="overlay.onPointerUp"
      @wheel="overlay.onCanvasWheel"
    />

    <!-- 放大镜 -->
    <div v-if="magVisible" class="magnifier" :style="{ left: `${magX}px`, top: `${magY}px` }">
      <canvas ref="magnifierRef" class="magnifier-canvas" width="200" height="200" />
      <div ref="infoRef" class="magnifier-info" />
    </div>

    <!-- 顶部工具条 -->
    <div class="toolbar">
      <span class="size-label">{{ sizeLabel }}</span>
      <span v-if="confirmHint" class="hint">{{ confirmHint }}</span>
      <div class="toolbar-sep" />
      <button
        class="t-btn"
        :class="{ active: showCrosshair }"
        :title="$t('captureOverlay.toggleCrosshair')"
        @click="toggleCrosshair"
      >
        <Crosshair :size="13" />
      </button>
      <button
        class="t-btn"
        :class="{ active: showMagnifier }"
        :title="$t('captureOverlay.toggleMagnifier')"
        @click="toggleMagnifier"
      >
        <Search :size="13" />
      </button>
      <div class="toolbar-sep" />
      <button class="t-btn cancel" :title="$t('captureOverlay.cancel')" @click="overlay.cancel">
        <X :size="14" />
      </button>
      <button
        class="t-btn primary"
        :disabled="isConfirming"
        :title="$t('captureOverlay.confirm')"
        @click="overlay.confirm"
      >
        <Check :size="14" />
      </button>
    </div>
  </div>
</template>

<style>
@import './CaptureOverlay.css';
</style>
