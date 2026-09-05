<!-- @author ygw -->
<!-- 钉住浮窗 — 只显示图片，悬停显示关闭按钮，原生拖拽，滚轮缩放 -->
<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { convertFileSrc } from '@tauri-apps/api/core';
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

/** 图片展示地址：落盘路径走 asset 协议 */
const imageSrc = computed(() => {
  const c = content.value.trim();
  if (c.startsWith('data:image/') || c.startsWith('http')) return c;
  if (c.startsWith('/')) return convertFileSrc(c);
  return c;
});

const isFile = computed(() => {
  if (contentType.value === 'image') return false;
  if (contentType.value === 'file') return true;
  const c = content.value.trim();
  return c.startsWith('/') && !c.includes('\n') && c.length < 500;
});

async function closePin() {
  try { await getCurrentWebviewWindow().destroy(); } catch { window.close(); }
}

// ═══════════ 滚轮缩放 — 等比缩放窗口大小 ═══════════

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
  <!--
    使用 data-tauri-drag-region 实现原生拖拽，避免 JS 异步 setPosition 导致的"躲鼠标"问题
    按钮通过 -webkit-app-region: no-drag 排除拖拽区域
  -->
  <div
    :class="['pin-root', { 'is-image': isImage }]"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
    @wheel.prevent="onWheel"
    data-tauri-drag-region
  >
    <!-- 图片模式 -->
    <template v-if="isImage">
      <img :src="imageSrc" class="pin-img" draggable="false" data-tauri-drag-region />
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
  user-select: none;
}

.pin-root.is-image {
  background: transparent;
  -webkit-backdrop-filter: none; backdrop-filter: none;
  border-radius: 4px;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
}

.pin-img {
  display: block;
  width: 100%; height: 100%;
  object-fit: contain;
  pointer-events: none;
  border-radius: 4px;
}

/* 悬停操作层 — 按钮排除拖拽区域 */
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
  -webkit-app-region: no-drag;
}
.close-ha:hover { background: rgba(255,59,48,0.85); color: #fff; }

.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* 文本模式 */
.pin-bar { height: 22px; display: flex; align-items: center; padding: 0 4px; flex-shrink: 0; }
.bar-btn {
  width: 16px; height: 16px; border: none; border-radius: 50%;
  background: rgba(0,0,0,0.06); color: rgba(0,0,0,0.4);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  -webkit-app-region: no-drag;
}
.bar-btn:hover { background: rgba(255,59,48,0.8); color: #fff; }
.pin-body { flex: 1; overflow: auto; padding: 0 8px 8px; }
.pin-file { font-family: 'SF Mono', Menlo, monospace; font-size: 12px; color: rgba(0,0,0,0.7); word-break: break-all; padding: 6px; }
.pin-text { font-family: 'SF Mono', Menlo, monospace; font-size: 12px; line-height: 1.5; color: rgba(0,0,0,0.85); white-space: pre-wrap; word-break: break-all; margin: 0; padding: 4px; }

@media (prefers-color-scheme: dark) {
  .pin-root:not(.is-image) { background: rgba(40,40,45,0.88); }
  .pin-root.is-image { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
  .bar-btn { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.5); }
  .pin-file { color: rgba(255,255,255,0.8); }
  .pin-text { color: rgba(255,255,255,0.9); }
}
</style>
