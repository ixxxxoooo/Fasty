<!-- @author ixxxxoooo -->
<!-- 超级面板 — 选中文本后全局弹出匹配命令浮窗（对标 uTools 超级面板） -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue';
import { useRouter } from 'vue-router';
import { listen } from '@tauri-apps/api/event';
import { hideWindow } from '@/services/tauri';
import { logger } from '@/utils/logger';
import type { ContentMatchResult, ActiveWindowInfo } from '@/types';

const router = useRouter();

/** 选中的文本内容 */
const selectedText = ref('');
/** 当前活动窗口信息 */
const windowInfo = ref<ActiveWindowInfo | null>(null);
/** 匹配结果列表 */
const matches = ref<ContentMatchResult[]>([]);
/** 当前选中的结果索引 */
const selectedIndex = ref(0);
/** 是否显示面板 */
const isVisible = ref(false);

/** 事件监听清理列表 */
const unlisteners: (() => void)[] = [];

/** 截取显示文本（过长时省略） */
const displayText = computed(() => {
  const text = selectedText.value;
  if (text.length > 50) return text.slice(0, 50) + '...';
  return text;
});

/**
 * 选择匹配项并跳转到对应插件
 * @param result 选中的匹配结果
 */
function selectMatch(result: ContentMatchResult) {
  isVisible.value = false;
  const query: Record<string, string> = {
    command: result.feature_code,
    matchType: result.match_type,
    from: 'super-panel',
  };
  if (selectedText.value) {
    query.initialContent = selectedText.value;
  }
  router.push({ path: `/plugin/${result.plugin_id}`, query });
}

/** 关闭面板并返回 Launcher */
async function closePanel() {
  isVisible.value = false;
  await hideWindow();
}

/** 键盘导航 */
function handleKeydown(e: KeyboardEvent) {
  if (!isVisible.value) return;

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault();
      if (selectedIndex.value < matches.value.length - 1) {
        selectedIndex.value++;
      }
      break;
    case 'ArrowUp':
      e.preventDefault();
      if (selectedIndex.value > 0) {
        selectedIndex.value--;
      }
      break;
    case 'Enter':
      e.preventDefault();
      if (matches.value[selectedIndex.value]) {
        selectMatch(matches.value[selectedIndex.value]);
      }
      break;
    case 'Escape':
      e.preventDefault();
      void closePanel();
      break;
  }
}

onMounted(async () => {
  // 监听超级面板事件
  const unShow = await listen<{
    selectedText: string;
    windowInfo: ActiveWindowInfo | null;
    matches: ContentMatchResult[];
  }>('super-panel-show', (event) => {
    const data = event.payload;
    selectedText.value = data.selectedText || '';
    windowInfo.value = data.windowInfo || null;
    matches.value = data.matches || [];
    selectedIndex.value = 0;
    isVisible.value = true;
    logger.info('super-panel', `超级面板触发: ${matches.value.length} 个匹配`);

    // 如果没有匹配结果，2 秒后自动关闭
    if (matches.value.length === 0) {
      setTimeout(() => {
        if (isVisible.value && matches.value.length === 0) {
          void closePanel();
        }
      }, 2000);
    }
  });
  unlisteners.push(unShow);

  // 全局键盘监听
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  unlisteners.forEach(fn => fn());
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <div class="super-panel-container" v-if="isVisible" @click="closePanel">
    <div class="super-panel" @click.stop>
      <!-- 选中文本预览 -->
      <div class="panel-header" v-if="selectedText || windowInfo">
        <div v-if="selectedText" class="selected-text">
          <span class="text-label">选中文本：</span>
          <span class="text-content">{{ displayText }}</span>
        </div>
        <div v-if="windowInfo" class="window-info">
          <span class="window-app">{{ windowInfo.app_name }}</span>
          <span v-if="windowInfo.window_title" class="window-title">— {{ windowInfo.window_title }}</span>
        </div>
      </div>

      <!-- 匹配结果列表 -->
      <div class="panel-list" v-if="matches.length > 0">
        <button
          v-for="(m, idx) in matches"
          :key="`${m.plugin_id}:${m.feature_code}:${idx}`"
          :class="['panel-item', { active: idx === selectedIndex }]"
          @click="selectMatch(m)"
          @mouseenter="selectedIndex = idx"
        >
          <div class="item-left">
            <span class="item-label">{{ m.label }}</span>
            <span class="item-type">{{ m.match_type }}</span>
          </div>
          <span class="item-plugin">{{ m.plugin_name }}</span>
        </button>
      </div>

      <!-- 空状态 -->
      <div class="panel-empty" v-else>
        <span>没有匹配的功能</span>
      </div>

      <!-- 底栏提示 -->
      <div class="panel-footer">
        <span class="hint">↑↓ 导航</span>
        <span class="hint">↵ 选择</span>
        <span class="hint">Esc 关闭</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.super-panel-container {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 60px;
  z-index: 1000;
}

.super-panel {
  width: 420px;
  max-height: 480px;
  background: var(--color-bg-secondary);
  border-radius: 12px;
  border: 1px solid var(--color-border-light);
  box-shadow: 0 12px 48px rgba(0, 0, 0, 0.3);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.panel-header {
  padding: 10px 14px;
  border-bottom: 1px solid var(--color-border-light);
  background: var(--color-bg-tertiary);
}

.selected-text {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  line-height: 1.4;
}

.text-label {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.text-content {
  color: var(--color-text-primary);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.window-info {
  margin-top: 4px;
  font-size: 11px;
  color: var(--color-text-tertiary);
  display: flex;
  align-items: center;
  gap: 4px;
}

.window-app {
  color: var(--color-accent);
  font-weight: 500;
}

.window-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-list {
  overflow-y: auto;
  padding: 4px;
  flex: 1;
}

.panel-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: background 0.1s;
}

.panel-item:hover,
.panel-item.active {
  background: var(--color-bg-tertiary);
}

.panel-item.active {
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
}

.item-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.item-label {
  font-size: 13px;
  color: var(--color-text-primary);
  font-weight: 500;
}

.item-type {
  font-size: 10px;
  color: var(--color-text-tertiary);
  background: var(--color-bg-tertiary);
  padding: 1px 5px;
  border-radius: 3px;
  flex-shrink: 0;
}

.item-plugin {
  font-size: 11px;
  color: var(--color-text-tertiary);
  flex-shrink: 0;
  margin-left: 8px;
}

.panel-empty {
  padding: 24px;
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: 13px;
}

.panel-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 6px 12px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-tertiary);
}

.hint {
  font-size: 11px;
  color: var(--color-text-tertiary);
}
</style>
