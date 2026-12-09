<!-- @author ixxxxoooo -->
<!-- 插件上下文菜单 — 支持主菜单 + 子菜单（hover 展开）、勾选、分隔线、快捷键提示 -->
<script setup lang="ts">
import type { Component } from 'vue';
import { Check, ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { nextTick, onUnmounted, ref, watch } from 'vue';

/** 菜单项定义 */
export interface MenuItem {
  /** 唯一标识 */
  id: string
  /** 显示文本 */
  label: string
  /** 右侧快捷键提示（如 '⌘D'） */
  shortcut?: string
  /** 图标组件 */
  icon?: Component
  /** 是否禁用 */
  disabled?: boolean
  /** 是否为分隔线（其他字段可忽略） */
  separator?: boolean
  /** 勾选状态（子菜单用） */
  checked?: boolean
  /** 子菜单项 */
  children?: MenuItem[]
}

const props = defineProps<{
  /** 是否显示 */
  visible: boolean
  /** 菜单项列表 */
  items: MenuItem[]
  /** 锚定元素（用于定位） */
  anchorEl: HTMLElement | null
}>();

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', id: string): void
}>();

/** 主菜单浮层引用 */
const menuRef = ref<HTMLDivElement | null>(null);
/** 子菜单浮层引用 */
const subMenuRef = ref<HTMLDivElement | null>(null);
/** 主菜单位置 */
const menuPos = ref({ top: 0, left: 0 });
/** 子菜单位置 */
const subMenuPos = ref({ top: 0, left: 0 });
/** 当前展开的子菜单父项 ID */
const activeSubmenu = ref<string | null>(null);
/** 当前高亮的子菜单项索引 */
const activeSubIndex = ref(-1);
/** 子菜单展开方向：'left' | 'right' */
const submenuPlacement = ref<'left' | 'right'>('left');
/** 子菜单延迟展开/收起定时器 */
let submenuTimer: ReturnType<typeof setTimeout> | null = null;

/** 全局事件监听器清理 */
let outsideHandler: ((e: PointerEvent) => void) | null = null;

/** 计算主菜单位置（锚定元素下方，溢出屏幕时向上/向左调整） */
function positionMenu() {
  const el = props.anchorEl;
  if (!el)
    return;
  const rect = el.getBoundingClientRect();
  const menuEl = menuRef.value;
  const menuWidth = menuEl?.offsetWidth || 210;
  const menuHeight = menuEl?.offsetHeight || 260;

  let top = rect.bottom + 4;
  let left = rect.right - menuWidth;

  // 底部溢出：向上弹出
  if (top + menuHeight > window.innerHeight - 8) {
    top = Math.max(8, rect.top - menuHeight - 4);
  }
  // 左侧溢出
  if (left < 8) {
    left = 8;
  }
  // 右侧溢出
  if (left + menuWidth > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - menuWidth - 8);
  }

  menuPos.value = { top, left };

  // 根据主菜单右侧空间更新子菜单展开方向预测
  const spaceOnRight = window.innerWidth - (left + menuWidth) - 12;
  submenuPlacement.value = spaceOnRight >= 190 ? 'right' : 'left';
}

/** 计算子菜单位置（优先右侧展开，不足时向左展开，两菜单留极小空隙避免完全紧贴） */
function positionSubmenu(parentEl: HTMLElement) {
  if (!menuRef.value)
    return;
  const parentRect = parentEl.getBoundingClientRect();
  const menuRect = menuRef.value.getBoundingClientRect();
  const subEl = subMenuRef.value;
  const subWidth = subEl?.offsetWidth || 184;
  const subHeight = subEl?.offsetHeight || 150;

  // 垂直位置：父项 top 减去子菜单 4px padding，使首项与父项对齐
  let top = parentRect.top - 4;

  const spaceOnRight = window.innerWidth - menuRect.right - 8;
  const spaceOnLeft = menuRect.left - 8;

  // 子菜单与主菜单之间留 2px 极小空隙（视觉上不紧贴，又不至于断档）
  const submenuGap = 2;

  let left: number;
  if (spaceOnRight >= subWidth) {
    // 右侧放得下：向右展开，留 2px 极小空隙
    left = menuRect.right + submenuGap;
    submenuPlacement.value = 'right';
  }
  else if (spaceOnLeft >= subWidth) {
    // 右侧放不下但左侧放得下：向左展开，留 2px 极小空隙
    left = menuRect.left - subWidth - submenuGap;
    submenuPlacement.value = 'left';
  }
  else {
    // 空间极度受限时，贴靠空间更大的一侧
    if (spaceOnRight >= spaceOnLeft) {
      left = Math.max(8, window.innerWidth - subWidth - 8);
      submenuPlacement.value = 'right';
    }
    else {
      left = 8;
      submenuPlacement.value = 'left';
    }
  }

  // 底部溢出
  if (top + subHeight > window.innerHeight - 8) {
    top = Math.max(8, window.innerHeight - subHeight - 8);
  }
  // 顶部溢出
  if (top < 8) {
    top = 8;
  }

  subMenuPos.value = { top, left };
}

/** 鼠标进入有子菜单的项 */
function onSubmenuEnter(item: MenuItem, event: MouseEvent) {
  if (submenuTimer)
    clearTimeout(submenuTimer);
  if (!item.children?.length) {
    // 延迟收起子菜单，避免鼠标经过时闪烁
    submenuTimer = setTimeout(() => {
      activeSubmenu.value = null;
    }, 100);
    return;
  }
  // 立即捕获元素引用 — event.currentTarget 在 setTimeout 回调时已变为 null
  const targetEl = event.currentTarget as HTMLElement;
  submenuTimer = setTimeout(() => {
    activeSubmenu.value = item.id;
    activeSubIndex.value = -1;
    // 预先定位一次（避免初始渲染瞬间闪烁）
    positionSubmenu(targetEl);
    nextTick(() => {
      // 待子菜单实际挂载后按真实尺寸精确校准
      positionSubmenu(targetEl);
    });
  }, 60);
}

/** 鼠标进入子菜单浮层（保持子菜单打开） */
function onSubMenuPanelEnter() {
  if (submenuTimer)
    clearTimeout(submenuTimer);
}

/** 鼠标离开子菜单浮层 */
function onSubMenuPanelLeave() {
  submenuTimer = setTimeout(() => {
    activeSubmenu.value = null;
  }, 150);
}

/** 点击菜单项 */
function onItemClick(item: MenuItem) {
  if (item.disabled || item.separator || item.children?.length)
    return;
  emit('select', item.id);
  emit('close');
}

/** 点击子菜单项 */
function onSubItemClick(item: MenuItem) {
  if (item.disabled)
    return;
  emit('select', item.id);
  // 子菜单选项切换后不关闭菜单，方便连续操作
}

/** 清理全局事件 */
function cleanupListeners() {
  if (outsideHandler) {
    document.removeEventListener('pointerdown', outsideHandler, true);
    outsideHandler = null;
  }
}

/** 监听显示状态 */
watch(
  () => props.visible,
  async (val) => {
    if (val) {
      await nextTick();
      positionMenu();
      // 注册点击外部关闭
      outsideHandler = (e: PointerEvent) => {
        const target = e.target as Node;
        if (menuRef.value?.contains(target))
          return;
        if (subMenuRef.value?.contains(target))
          return;
        // 不拦截锚定元素的点击（让按钮自己的 toggle 生效）
        if (props.anchorEl?.contains(target))
          return;
        emit('close');
      };
      // 延迟注册避免本次点击立即触发关闭
      requestAnimationFrame(() => {
        if (outsideHandler) {
          document.addEventListener('pointerdown', outsideHandler, true);
        }
      });
    }
    else {
      cleanupListeners();
      activeSubmenu.value = null;
    }
  },
);

onUnmounted(() => {
  cleanupListeners();
  if (submenuTimer)
    clearTimeout(submenuTimer);
});
</script>

<template>
  <Teleport to="body">
    <!-- 主菜单 -->
    <div
      v-if="visible"
      ref="menuRef"
      class="plugin-ctx-menu"
      :style="{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }"
      @mouseleave="onSubMenuPanelLeave"
    >
      <template v-for="item in items" :key="item.id">
        <!-- 分隔线 -->
        <div v-if="item.separator" class="plugin-ctx-menu__separator" />
        <!-- 普通菜单项 -->
        <button
          v-else
          type="button"
          class="plugin-ctx-menu__item"
          :class="{
            'plugin-ctx-menu__item--disabled': item.disabled,
            'plugin-ctx-menu__item--has-children': item.children?.length,
            'plugin-ctx-menu__item--active': activeSubmenu === item.id,
          }"
          :disabled="item.disabled"
          @click="onItemClick(item)"
          @mouseenter="onSubmenuEnter(item, $event)"
        >
          <span class="plugin-ctx-menu__item-label">{{ item.label }}</span>
          <span v-if="item.shortcut" class="plugin-ctx-menu__item-shortcut">{{ item.shortcut }}</span>
          <component
            :is="submenuPlacement === 'left' ? ChevronLeft : ChevronRight"
            v-if="item.children?.length"
            :size="12"
            class="plugin-ctx-menu__item-arrow"
          />
        </button>
      </template>
    </div>

    <!-- 子菜单 -->
    <div
      v-if="visible && activeSubmenu"
      ref="subMenuRef"
      class="plugin-ctx-menu plugin-ctx-menu--sub"
      :class="[`plugin-ctx-menu--${submenuPlacement}`]"
      :style="{ top: `${subMenuPos.top}px`, left: `${subMenuPos.left}px` }"
      @mouseenter="onSubMenuPanelEnter"
      @mouseleave="onSubMenuPanelLeave"
    >
      <template v-for="parent in items" :key="parent.id">
        <template v-if="parent.id === activeSubmenu && parent.children">
          <button
            v-for="(child, idx) in parent.children"
            :key="child.id"
            type="button"
            class="plugin-ctx-menu__item plugin-ctx-menu__item--checkable"
            :class="{
              'plugin-ctx-menu__item--disabled': child.disabled,
              'plugin-ctx-menu__item--highlight': idx === activeSubIndex,
            }"
            :disabled="child.disabled"
            @click="onSubItemClick(child)"
            @mouseenter="activeSubIndex = idx"
          >
            <Check v-if="child.checked" :size="14" class="plugin-ctx-menu__item-check" />
            <span v-else class="plugin-ctx-menu__item-check-placeholder" />
            <span class="plugin-ctx-menu__item-label">{{ child.label }}</span>
          </button>
        </template>
      </template>
    </div>
  </Teleport>
</template>

<!-- 浮层样式：非 scoped，因 Teleport 到 body 脱离组件 DOM -->
<style>
.plugin-ctx-menu {
  position: fixed;
  z-index: 3000;
  min-width: 200px;
  max-width: 260px;
  padding: var(--space-2);
  background: var(--color-surface-glass);
  border-radius: var(--radius-lg);
  box-shadow:
    var(--shadow-lg),
    inset 0 0 0 0.5px var(--color-surface-border);
  animation: plugin-ctx-menu-in var(--duration-normal) var(--ease-emphasized);
  backdrop-filter: blur(var(--blur-lg)) saturate(1.8);
  -webkit-backdrop-filter: blur(var(--blur-lg)) saturate(1.8);
}

.plugin-ctx-menu--sub {
  min-width: 180px;
}

.plugin-ctx-menu--left {
  transform-origin: top right;
}

.plugin-ctx-menu--right {
  transform-origin: top left;
}

@keyframes plugin-ctx-menu-in {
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
.plugin-ctx-menu__separator {
  height: 0.5px;
  margin: var(--space-2) var(--space-3);
  background: var(--color-separator);
}

/* 菜单项 */
.plugin-ctx-menu__item {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  width: 100%;
  padding: var(--space-3) var(--space-5);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
  line-height: var(--leading-snug);
}

.plugin-ctx-menu__item:hover:not(:disabled),
.plugin-ctx-menu__item--active,
.plugin-ctx-menu__item--highlight {
  background: var(--color-accent-soft);
}

.plugin-ctx-menu__item--disabled {
  cursor: not-allowed;
  opacity: var(--opacity-disabled);
}

/* 标签文本 */
.plugin-ctx-menu__item-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 快捷键提示 */
.plugin-ctx-menu__item-shortcut {
  flex-shrink: 0;
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  font-family:
    system-ui,
    -apple-system,
    sans-serif;
}

/* 子菜单箭头 */
.plugin-ctx-menu__item-arrow {
  flex-shrink: 0;
  color: var(--color-text-tertiary);
}

/* 勾选图标 */
.plugin-ctx-menu__item-check {
  flex-shrink: 0;
  width: 14px;
  color: var(--color-accent);
}

/* 勾选占位（未选中时保持对齐） */
.plugin-ctx-menu__item-check-placeholder {
  flex-shrink: 0;
  width: 14px;
}

/* 可勾选项内边距调整 */
.plugin-ctx-menu__item--checkable {
  padding-left: 6px;
}
</style>
