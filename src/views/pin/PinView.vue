<!-- @author ygw -->
<!-- 钉到桌面浮窗 — 独立窗口展示文本或图片内容，支持透明背景 -->
<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute } from 'vue-router';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { X } from 'lucide-vue-next';

const route = useRoute();

/** 展示的内容 */
const content = ref('');
/** 内容类型 */
const contentType = ref('text');

/** 是否为图片内容 */
const isImage = computed(() => {
  if (contentType.value === 'image') return true;
  const c = content.value.trim();
  return c.startsWith('data:image/') ||
    /^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(c);
});

/** 是否为文件路径 */
const isFile = computed(() => {
  if (contentType.value === 'file') return true;
  const c = content.value.trim();
  return c.startsWith('/') && !c.includes('\n') && c.length < 500;
});

/** 关闭浮窗 */
async function closePin() {
  try {
    const win = getCurrentWebviewWindow();
    await win.destroy();
  } catch {
    window.close();
  }
}

/** 转义 HTML 特殊字符 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** 图片加载后调整窗口为图片原始尺寸 */
async function onImageLoad(e: Event) {
  const img = e.target as HTMLImageElement;
  if (!img) return;
  try {
    const win = getCurrentWebviewWindow();
    const dragBarH = 24;
    const padding = 8;
    // 限制最大尺寸不超过屏幕 80%
    const maxW = window.screen.width * 0.8;
    const maxH = window.screen.height * 0.8;
    const w = Math.min(img.naturalWidth + padding * 2, maxW);
    const h = Math.min(img.naturalHeight + dragBarH + padding, maxH);
    await win.setSize(new (await import('@tauri-apps/api/dpi')).LogicalSize(w, h));
  } catch {
    // 非 Tauri 环境忽略
  }
}

onMounted(() => {
  // 兼容两种参数格式：
  // 格式 1: ?data=JSON（ClipboardHistory 使用）
  // 格式 2: ?type=xxx&content=xxx（Screenshot 使用）
  const rawData = route.query.data;
  const rawType = route.query.type;
  const rawContent = route.query.content;

  if (typeof rawData === 'string' && rawData) {
    try {
      const parsed = JSON.parse(rawData) as { content: string; type: string };
      content.value = parsed.content || '';
      contentType.value = parsed.type || 'text';
    } catch {
      content.value = '';
    }
  } else if (typeof rawContent === 'string' && rawContent) {
    content.value = decodeURIComponent(rawContent);
    contentType.value = (typeof rawType === 'string' ? rawType : 'text');
  }
});
</script>

<template>
  <div :class="['pin-view', { 'pin-image-mode': isImage }]">
    <!-- 拖拽栏 + 关闭按钮 -->
    <div class="pin-drag-bar" data-tauri-drag-region>
      <button class="pin-close-btn" @click="closePin" title="关闭">
        <X :size="12" />
      </button>
    </div>

    <!-- 内容区 -->
    <div class="pin-content">
      <!-- 图片展示 — 原始尺寸 -->
      <img v-if="isImage" :src="content" alt="钉住图片" class="pin-image" @load="onImageLoad" />

      <!-- 文件路径展示 -->
      <div v-else-if="isFile" class="pin-file">
        <span class="pin-file-path">{{ content }}</span>
      </div>

      <!-- 文本展示 -->
      <pre v-else class="pin-text" v-html="escapeHtml(content)" />
    </div>
  </div>
</template>

<style scoped>
.pin-view {
  display: flex;
  flex-direction: column;
  height: 100vh;
  width: 100%;
  border-radius: 10px;
  overflow: hidden;
  /* 文本模式：浅色半透明毛玻璃 */
  background: rgba(255, 255, 255, 0.85);
  -webkit-backdrop-filter: blur(24px);
  backdrop-filter: blur(24px);
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.12);
}

/* 图片模式：完全透明背景 */
.pin-view.pin-image-mode {
  background: transparent;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.15);
}

@media (prefers-color-scheme: dark) {
  .pin-view:not(.pin-image-mode) {
    background: rgba(40, 40, 45, 0.88);
  }
}

.pin-drag-bar {
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding: 0 6px;
  flex-shrink: 0;
  cursor: grab;
}

.pin-close-btn {
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.08);
  color: rgba(0, 0, 0, 0.45);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}
.pin-image-mode .pin-close-btn {
  background: rgba(0, 0, 0, 0.35);
  color: rgba(255, 255, 255, 0.8);
}
.pin-close-btn:hover {
  background: rgba(255, 59, 48, 0.8);
  color: #fff;
}

@media (prefers-color-scheme: dark) {
  .pin-close-btn {
    background: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.5);
  }
}

.pin-content {
  flex: 1;
  overflow: auto;
  padding: 0 8px 8px;
}

.pin-image {
  display: block;
  border-radius: 4px;
}

.pin-file {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
}
.pin-file-path {
  font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', 'Menlo', monospace;
  font-size: 13px;
  color: rgba(0, 0, 0, 0.75);
  word-break: break-all;
}

.pin-text {
  font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', 'Menlo', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(0, 0, 0, 0.85);
  white-space: pre-wrap;
  word-break: break-all;
  user-select: text;
  margin: 0;
  padding: 4px;
}

@media (prefers-color-scheme: dark) {
  .pin-file-path { color: rgba(255, 255, 255, 0.8); }
  .pin-text { color: rgba(255, 255, 255, 0.9); }
}
</style>
