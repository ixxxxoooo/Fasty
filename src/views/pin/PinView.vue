<!-- @author ygw -->
<!-- 钉住浮窗 — 只显示图片，鼠标悬停显示按钮，支持滚轮缩放和拖拽 -->
<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { X } from 'lucide-vue-next';

const route = useRoute();
const content = ref('');
const contentType = ref('text');
const hovered = ref(false);

const isImage = computed(() => {
  if (contentType.value === 'image') return true;
  const c = content.value.trim();
  return c.startsWith('data:image/') ||
    /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(c);
});

const isFile = computed(() => {
  if (contentType.value === 'file') return true;
  const c = content.value.trim();
  return c.startsWith('/') && !c.includes('\n') && c.length < 500;
});

async function closePin() {
  try { await getCurrentWebviewWindow().destroy(); } catch { window.close(); }
}

// ═══════════ 拖拽移动 ═══════════

let dragStartX = 0, dragStartY = 0;
let winStartX = 0, winStartY = 0;
let isDragging = false;

async function startDrag(e: MouseEvent) {
  if (e.button !== 0) return;
  isDragging = true;
  dragStartX = e.screenX;
  dragStartY = e.screenY;
  try {
    const win = getCurrentWebviewWindow();
    const pos = await win.outerPosition();
    const sf = await win.scaleFactor();
    winStartX = pos.x / sf;
    winStartY = pos.y / sf;
  } catch {}
  document.addEventListener('mousemove', onDrag);
  document.addEventListener('mouseup', stopDrag);
}

async function onDrag(e: MouseEvent) {
  if (!isDragging) return;
  const dx = e.screenX - dragStartX;
  const dy = e.screenY - dragStartY;
  try {
    const { LogicalPosition } = await import('@tauri-apps/api/dpi');
    await getCurrentWebviewWindow().setPosition(new LogicalPosition(winStartX + dx, winStartY + dy));
  } catch {}
}

function stopDrag() {
  isDragging = false;
  document.removeEventListener('mousemove', onDrag);
  document.removeEventListener('mouseup', stopDrag);
}

// ═══════════ 滚轮缩放 — 等比缩放窗口大小 ═══════════

/** 原始窗口宽高（首次记录） */
let baseW = 0;
let baseH = 0;
let currentScale = 1;

async function onWheel(e: WheelEvent) {
  e.preventDefault();
  const delta = e.deltaY > 0 ? -0.05 : 0.05;
  currentScale = Math.max(0.2, Math.min(5, currentScale + delta));
  const newW = Math.round(baseW * currentScale);
  const newH = Math.round(baseH * currentScale);
  try {
    const { LogicalSize } = await import('@tauri-apps/api/dpi');
    await getCurrentWebviewWindow().setSize(new LogicalSize(Math.max(60, newW), Math.max(40, newH)));
  } catch {}
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ═══════════ 初始化 ═══════════

onMounted(async () => {
  const rawData = route.query.data;
  const rawType = route.query.type;
  const rawContent = route.query.content;
  const rawW = route.query.w;
  const rawH = route.query.h;

  if (typeof rawW === 'string' && parseInt(rawW)) baseW = parseInt(rawW);
  if (typeof rawH === 'string' && parseInt(rawH)) baseH = parseInt(rawH);

  if (typeof rawData === 'string' && rawData) {
    try {
      const parsed = JSON.parse(rawData) as { content: string; type: string };
      content.value = parsed.content || '';
      contentType.value = parsed.type || 'text';
    } catch { content.value = ''; }
  } else if (typeof rawContent === 'string' && rawContent) {
    content.value = decodeURIComponent(rawContent);
    contentType.value = (typeof rawType === 'string' ? rawType : 'text');
  }

  /* 如果没有传入宽高参数，用当前窗口大小作为基准 */
  if (!baseW || !baseH) {
    try {
      const win = getCurrentWebviewWindow();
      const size = await win.outerSize();
      const sf = await win.scaleFactor();
      baseW = size.width / sf;
      baseH = size.height / sf;
    } catch {
      baseW = window.innerWidth;
      baseH = window.innerHeight;
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === 'w')) {
      e.preventDefault();
      void closePin();
    }
  });
});
</script>

<template>
  <div
    :class="['pin-root', { 'is-image': isImage }]"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @mousedown="startDrag"
    @wheel.prevent="onWheel"
  >
    <!-- 图片模式 -->
    <template v-if="isImage">
      <img :src="content" class="pin-img" draggable="false" />
      <transition name="fade">
        <div v-show="hovered" class="hover-actions">
          <button class="ha-btn close-ha" @click.stop="closePin" title="关闭 ESC">
            <X :size="12" />
          </button>
        </div>
      </transition>
    </template>

    <!-- 文本 / 文件模式 -->
    <template v-else>
      <div class="pin-bar" data-tauri-drag-region>
        <div style="flex:1" data-tauri-drag-region />
        <button class="bar-btn" @click.stop="closePin" title="关闭"><X :size="12" /></button>
      </div>
      <div class="pin-body">
        <div v-if="isFile" class="pin-file"><span>{{ content }}</span></div>
        <pre v-else class="pin-text" v-html="escapeHtml(content)" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.pin-root {
  width: 100%; height: 100vh;
  overflow: hidden; position: relative;
  border-radius: 6px;
  background: rgba(255,255,255,0.88);
  -webkit-backdrop-filter: blur(24px); backdrop-filter: blur(24px);
  box-shadow: 0 2px 12px rgba(0,0,0,0.12);
  cursor: grab; user-select: none;
}
.pin-root:active { cursor: grabbing; }

.pin-root.is-image {
  background: transparent;
  -webkit-backdrop-filter: none; backdrop-filter: none;
  box-shadow: 0 1px 6px rgba(0,0,0,0.10);
  border-radius: 4px;
}

.pin-img {
  display: block;
  width: 100%; height: 100%;
  object-fit: contain;
  pointer-events: none;
}

/* 悬停操作层 */
.hover-actions {
  position: absolute; top: 4px; right: 4px;
  display: flex; gap: 4px; z-index: 10;
}
.ha-btn {
  width: 22px; height: 22px; border: none; border-radius: 50%;
  background: rgba(0,0,0,0.45); color: rgba(255,255,255,0.9);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: background 0.15s;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
}
.close-ha:hover { background: rgba(255,59,48,0.85); color: #fff; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* 文本模式 */
.pin-bar { height: 22px; display: flex; align-items: center; padding: 0 4px; flex-shrink: 0; }
.bar-btn { width: 16px; height: 16px; border: none; border-radius: 50%; background: rgba(0,0,0,0.06); color: rgba(0,0,0,0.4); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.bar-btn:hover { background: rgba(255,59,48,0.8); color: #fff; }
.pin-body { flex: 1; overflow: auto; padding: 0 8px 8px; }
.pin-file { font-family: 'SF Mono', Menlo, monospace; font-size: 12px; color: rgba(0,0,0,0.7); word-break: break-all; padding: 6px; }
.pin-text { font-family: 'SF Mono', Menlo, monospace; font-size: 12px; line-height: 1.5; color: rgba(0,0,0,0.85); white-space: pre-wrap; word-break: break-all; margin: 0; padding: 4px; }

@media (prefers-color-scheme: dark) {
  .pin-root:not(.is-image) { background: rgba(40,40,45,0.88); }
  .bar-btn { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.5); }
  .pin-file { color: rgba(255,255,255,0.8); }
  .pin-text { color: rgba(255,255,255,0.9); }
}
</style>
