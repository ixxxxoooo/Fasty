<!-- @author ygw -->
<!-- 钉到桌面浮窗 — 独立窗口展示文本或图片内容 -->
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

onMounted(() => {
  // 从 URL query 恢复内容数据
  const rawData = route.query.data;
  if (typeof rawData === 'string' && rawData) {
    try {
      const parsed = JSON.parse(rawData) as { content: string; type: string };
      content.value = parsed.content || '';
      contentType.value = parsed.type || 'text';
    } catch {
      content.value = '';
    }
  }
});
</script>

<template>
  <div class="pin-view">
    <!-- 拖拽栏 + 关闭按钮 -->
    <div class="pin-drag-bar" data-tauri-drag-region>
      <button class="pin-close-btn" @click="closePin" title="关闭">
        <X :size="12" />
      </button>
    </div>

    <!-- 内容区 -->
    <div class="pin-content">
      <!-- 图片展示 -->
      <img v-if="isImage" :src="content" alt="钉住图片" class="pin-image" />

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
  border-radius: 12px;
  overflow: hidden;
  background: rgba(30, 30, 30, 0.92);
  -webkit-backdrop-filter: blur(20px);
  backdrop-filter: blur(20px);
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
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
}
.pin-close-btn:hover {
  background: rgba(255, 59, 48, 0.8);
  color: #fff;
}

.pin-content {
  flex: 1;
  overflow: auto;
  padding: 4px 12px 12px;
}

.pin-image {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 6px;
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
  color: rgba(255, 255, 255, 0.85);
  word-break: break-all;
}

.pin-text {
  font-family: -apple-system, BlinkMacSystemFont, 'SF Mono', 'Menlo', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.9);
  white-space: pre-wrap;
  word-break: break-all;
  user-select: text;
  margin: 0;
}
</style>
