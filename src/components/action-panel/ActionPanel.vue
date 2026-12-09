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
  background: var(--color-scrim);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 80px;
  z-index: 1000;
  animation: scrim-in var(--duration-normal) var(--ease-standard);
}

.action-panel {
  width: 480px;
  max-height: 400px;
  background: var(--color-bg-primary);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transform-origin: top center;
  animation: surface-in var(--duration-slow) var(--ease-emphasized);
}

@keyframes scrim-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.panel-header {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-6) var(--space-8);
  border-bottom: 0.5px solid var(--color-separator);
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
  font-size: var(--text-md);
  letter-spacing: var(--tracking-tight);
  color: var(--color-text-primary);
  user-select: text;
  caret-color: var(--color-caret);
}

.panel-search-input::placeholder {
  color: var(--color-text-tertiary);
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
  border-radius: var(--radius-pill);
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-standard),
    color var(--duration-fast) var(--ease-standard);
}

.panel-close:hover {
  background: var(--color-fill-active);
  color: var(--color-text-primary);
}

.action-list {
  list-style: none;
  overflow-y: auto;
  padding: var(--space-2);
}

.action-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-5) var(--space-6);
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: var(--text-md);
  letter-spacing: var(--tracking-tight);
  transition: background-color var(--duration-fast) var(--ease-standard);
}

/* 只有键盘选中才高亮 */
.action-item.selected {
  background: var(--color-accent);
  color: var(--color-on-accent);
}

/* 鼠标悬停轻微背景，不改变选中 */
.action-item:not(.selected):hover {
  background: var(--color-fill-hover);
}

.action-item.disabled {
  opacity: var(--opacity-disabled);
  pointer-events: none;
}

.action-shortcut {
  font-size: var(--text-sm);
  opacity: var(--opacity-muted);
  font-family: var(--font-mono);
}

.panel-empty {
  padding: var(--space-12) var(--space-8);
  text-align: center;
  color: var(--color-text-tertiary);
  font-size: var(--text-base);
}
</style>
