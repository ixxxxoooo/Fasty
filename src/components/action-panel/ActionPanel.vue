<!-- @author ixxxxoooo -->
<!-- Action Panel — ⌘+K 操作面板 -->
<script setup lang="ts">
import type { ActionItem } from '@/types';
import { Search, X } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { cn } from '@/utils/cn';
import { logger } from '@/utils/logger';

interface Props {
  actions: ActionItem[]
  visible: boolean
}

const props = defineProps<Props>();

const emit = defineEmits<{
  close: []
  execute: [action: ActionItem]
}>();

const query = ref('');
const selectedIndex = ref(0);
const inputRef = ref<HTMLInputElement | null>(null);
const itemRefs = ref<(HTMLElement | null)[]>([]);

/** 过滤后的操作列表 */
const filteredActions = computed(() => {
  const q = query.value.trim().toLowerCase();
  if (!q)
    return props.actions;
  return props.actions.filter(a => a.label.toLowerCase().includes(q) || a.group?.toLowerCase().includes(q));
});

/** 面板显示时聚焦搜索框 */
watch(
  () => props.visible,
  async (visible) => {
    if (visible) {
      query.value = '';
      selectedIndex.value = 0;
      await nextTick();
      inputRef.value?.focus();
    }
  },
);

/** 选中索引变化时滚动到可见区域 */
watch(selectedIndex, async () => {
  await nextTick();
  const el = itemRefs.value[selectedIndex.value];
  el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});

/**
 * 键盘导航处理
 * @param event 键盘事件
 */
function handleKeydown(event: KeyboardEvent) {
  if (!props.visible)
    return;

  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault();
      if (selectedIndex.value < filteredActions.value.length - 1) {
        selectedIndex.value++;
      }
      break;
    case 'ArrowUp':
      event.preventDefault();
      if (selectedIndex.value > 0)
        selectedIndex.value--;
      break;
    case 'Enter':
      event.preventDefault();
      if (filteredActions.value[selectedIndex.value]) {
        executeAction(filteredActions.value[selectedIndex.value]);
      }
      break;
    case 'Escape':
      event.preventDefault();
      emit('close');
      break;
  }
}

/**
 * 执行操作
 * @param action 操作项
 */
async function executeAction(action: ActionItem) {
  if (action.disabled)
    return;
  try {
    await action.action();
  }
  catch (e) {
    logger.error('action-panel', '执行操作失败', e);
    return;
  }
  emit('execute', action);
  emit('close');
}
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="action-panel-overlay" @click="emit('close')">
      <div class="action-panel" @click.stop @keydown="handleKeydown">
        <div class="panel-header">
          <Search :size="16" class="panel-search-icon" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            :placeholder="$t('actionPanel.searchPlaceholder')"
            class="panel-search-input"
            spellcheck="false"
          >
          <button class="panel-close" @click="emit('close')">
            <X :size="16" />
          </button>
        </div>

        <ul v-if="filteredActions.length > 0" class="action-list">
          <li
            v-for="(action, index) in filteredActions"
            :key="action.id"
            :ref="(el) => (itemRefs[index] = el as HTMLElement | null)"
            :class="
              cn('action-item', {
                selected: index === selectedIndex,
                disabled: action.disabled,
              })
            "
            @click="executeAction(action)"
          >
            <span class="action-label">{{ action.label }}</span>
            <span v-if="action.shortcut" class="action-shortcut">
              {{ action.shortcut }}
            </span>
          </li>
        </ul>

        <div v-else class="panel-empty">
          {{ $t('actionPanel.noMatch') }}
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.action-panel-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 80px;
  z-index: 1000;
}

.action-panel {
  width: 480px;
  max-height: 400px;
  background: var(--color-bg-primary);
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border-light);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border-light);
}

.panel-search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.panel-search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 14px;
  color: var(--color-text-primary);
  user-select: text;
  caret-color: var(--color-caret);
}

.panel-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.panel-close:hover {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
}

.action-list {
  list-style: none;
  overflow-y: auto;
  padding: 4px;
}

.action-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: 14px;
  transition: background 0.1s ease;
}

/* 只有键盘选中才高亮 */
.action-item.selected {
  background: var(--color-accent);
  color: #ffffff;
}

/* 鼠标悬停轻微背景，不改变选中 */
.action-item:not(.selected):hover {
  background: var(--color-bg-secondary);
}

.action-item.disabled {
  opacity: 0.4;
  pointer-events: none;
}

.action-shortcut {
  font-size: 12px;
  opacity: 0.7;
  font-family: var(--font-mono);
}

.panel-empty {
  padding: 32px;
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: 14px;
}
</style>
