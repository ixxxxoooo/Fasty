<!-- @author ixxxxoooo -->
<!-- 全局应用原生风格右键上下文菜单 — 模拟 macOS 原生弹出菜单质感 -->
<script setup lang="ts">
import type { AppContextMenuItem } from '@/composables/useAppContextMenu';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {

  closeContextMenu,
  isMenuVisible,
  menuItems,
  menuPosition,
} from '@/composables/useAppContextMenu';
import { logger } from '@/utils/logger';

const menuRef = ref<HTMLDivElement | null>(null);
const pos = ref({ top: 0, left: 0 });

/** 计算菜单展示坐标（碰撞检测防溢出） */
function updatePosition() {
  const menuEl = menuRef.value;
  const menuWidth = menuEl?.offsetWidth || 180;
  const menuHeight = menuEl?.offsetHeight || 160;

  let left = menuPosition.value.x;
  let top = menuPosition.value.y;

  // 右侧溢出向左弹
  if (left + menuWidth > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - menuWidth - 8);
  }
  // 底部溢出向上弹
  if (top + menuHeight > window.innerHeight - 8) {
    top = Math.max(8, window.innerHeight - menuHeight - 8);
  }

  pos.value = { top, left };
}

/** 执行菜单项动作并关闭菜单 */
async function onItemClick(item: AppContextMenuItem) {
  if (item.disabled || item.separator)
    return;
  closeContextMenu();
  if (item.action) {
    try {
      await item.action();
    }
    catch (err) {
      logger.error('context-menu', '执行菜单项动作失败', err);
    }
  }
}

/** 外部点击关闭 */
function handlePointerDown(e: PointerEvent) {
  if (!isMenuVisible.value)
    return;
  if (menuRef.value && !menuRef.value.contains(e.target as Node)) {
    closeContextMenu();
  }
}

/** 键盘 Escape 关闭 */
function handleKeyDown(e: KeyboardEvent) {
  if (isMenuVisible.value && e.key === 'Escape') {
    closeContextMenu();
  }
}

/** 页面滚动或失焦关闭 */
function handleDismiss() {
  if (isMenuVisible.value) {
    closeContextMenu();
  }
}

watch(isMenuVisible, async (visible) => {
  if (visible) {
    await nextTick();
    updatePosition();
  }
});

onMounted(() => {
  window.addEventListener('pointerdown', handlePointerDown, true);
  window.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('scroll', handleDismiss, true);
  window.addEventListener('blur', handleDismiss);
});

onUnmounted(() => {
  window.removeEventListener('pointerdown', handlePointerDown, true);
  window.removeEventListener('keydown', handleKeyDown, true);
  window.removeEventListener('scroll', handleDismiss, true);
  window.removeEventListener('blur', handleDismiss);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isMenuVisible && menuItems.length > 0"
      ref="menuRef"
      class="app-ctx-menu"
      :style="{ top: `${pos.top}px`, left: `${pos.left}px` }"
      @contextmenu.prevent.stop
    >
      <template v-for="(item, index) in menuItems" :key="item.id || index">
        <!-- 分隔线 -->
        <div v-if="item.separator" class="app-ctx-menu__separator" />

        <!-- 菜单项 -->
        <button
          v-else
          type="button"
          class="app-ctx-menu__item"
          :class="{ 'app-ctx-menu__item--disabled': item.disabled }"
          :disabled="item.disabled"
          @click="onItemClick(item)"
        >
          <!-- 图标 -->
          <component :is="item.icon" v-if="item.icon" :size="14" class="app-ctx-menu__item-icon" />

          <!-- 标签文本 -->
          <span class="app-ctx-menu__item-label">{{ item.label }}</span>

          <!-- 快捷键提示 -->
          <span v-if="item.shortcut" class="app-ctx-menu__item-shortcut">
            {{ item.shortcut }}
          </span>
        </button>
      </template>
    </div>
  </Teleport>
</template>

<style>
/* 全局应用原生上下文菜单：非 scoped 适应 Teleport */
.app-ctx-menu {
  position: fixed;
  z-index: 999999;
  min-width: 170px;
  max-width: 240px;
  padding: 4px;
  background: color-mix(in srgb, var(--color-bg-primary) 92%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-border) 80%, transparent);
  border-radius: var(--radius-md, 8px);
  box-shadow:
    0 10px 30px rgba(0, 0, 0, 0.22),
    0 2px 8px rgba(0, 0, 0, 0.1),
    0 0 0 0.5px rgba(255, 255, 255, 0.1) inset;
  backdrop-filter: blur(24px) saturate(180%);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  animation: app-ctx-menu-in 0.1s cubic-bezier(0.16, 1, 0.3, 1);
  user-select: none;
  -webkit-user-select: none;
}

@keyframes app-ctx-menu-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

/* 分隔线 */
.app-ctx-menu__separator {
  height: 1px;
  margin: 4px 6px;
  background: color-mix(in srgb, var(--color-border-light, var(--color-border)) 60%, transparent);
}

/* 菜单项 */
.app-ctx-menu__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 5px 8px;
  border: none;
  border-radius: var(--radius-sm, 4px);
  background: transparent;
  color: var(--color-text-primary);
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition:
    background 0.06s ease,
    color 0.06s ease;
  line-height: 1.3;
}

.app-ctx-menu__item:hover:not(:disabled) {
  background: var(--color-accent);
  color: #ffffff;
}

.app-ctx-menu__item:hover:not(:disabled) .app-ctx-menu__item-shortcut,
.app-ctx-menu__item:hover:not(:disabled) .app-ctx-menu__item-icon {
  color: #ffffff;
}

.app-ctx-menu__item--disabled {
  cursor: default;
  opacity: 0.35;
}

/* 菜单项图标 */
.app-ctx-menu__item-icon {
  flex-shrink: 0;
  color: var(--color-text-secondary);
}

/* 标签文本 */
.app-ctx-menu__item-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 快捷键指示标签 */
.app-ctx-menu__item-shortcut {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
  letter-spacing: 0.5px;
}
</style>
