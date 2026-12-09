<!-- @author ixxxxoooo -->
<!-- 通用下拉选择器 — 遵循 Fasty design tokens，替代原生 select；Teleport 浮层避免被父容器裁剪 -->
<script setup lang="ts">
import { Check, ChevronDown } from 'lucide-vue-next';
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';

export interface AppSelectOption {
  value: string | number
  label: string
  disabled?: boolean
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number | null
    options: AppSelectOption[]
    placeholder?: string
    disabled?: boolean
    size?: 'sm' | 'md'
    /** 可选：固定浮层宽度（px）；不传则按触发器与内容自适应 */
    menuWidth?: number
  }>(),
  {
    placeholder: '',
    disabled: false,
    size: 'md',
    menuWidth: undefined,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string | number): void
  (e: 'change', value: string | number): void
}>();

/** 唯一实例 ID（避免多个 AppSelect 共用同一 id） */
const uid = `app-select-menu-${Math.random().toString(36).slice(2, 9)}`;

/** 触发按钮引用 */
const triggerRef = ref<HTMLButtonElement | null>(null);
/** 浮层引用（用于点击外部判断） */
const menuRef = ref<HTMLDivElement | null>(null);
/** 是否展开 */
const open = ref(false);
/** 当前高亮选项下标 */
const activeIndex = ref(-1);

/** 当前选中项（按字符串比较兼容数字/字符串值） */
const selected = computed(() => props.options.find(o => String(o.value) === String(props.modelValue)));
/** 显示文本 */
const display = computed(() => selected.value?.label || props.placeholder || '');

/** 浮层坐标（带 px 单位的样式对象） */
const menuStyle = computed(() => ({
  position: 'fixed' as const,
  zIndex: 9999,
  top: `${menuPos.value.top}px`,
  left: `${menuPos.value.left}px`,
  width: `${menuPos.value.width}px`,
}));

/** 浮层原始坐标 */
const menuPos = ref({ top: 0, left: 0, width: 0 });

/** 是否为紧凑尺寸 */
const isSm = computed(() => props.size === 'sm');

/** 菜单开启时全局监听 */
let outsideHandler: ((e: PointerEvent) => void) | null = null;
let posHandler: (() => void) | null = null;

/** 计算浮层定位（固定定位相对视口；底部放不下则向上弹出；宽度随内容扩展） */
function positionMenu() {
  const el = triggerRef.value;
  if (!el)
    return;
  const rect = el.getBoundingClientRect();
  const estHeight = Math.min(props.options.length * 30 + 10, 240);

  // 按最长选项估算内容宽度（中文按全角近似），并与触发器取较大值
  const longest = props.options.reduce((max, o) => Math.max(max, String(o.label).length), 0);
  const contentWidth = Math.ceil(longest * (isSm.value ? 8 : 9) + 56);
  const minAdaptive = isSm.value ? 72 : 120;
  // menuWidth 视为最小宽度，避免勾选图标挤掉文案
  const width = Math.min(
    Math.max(props.menuWidth ?? 0, rect.width, contentWidth, minAdaptive),
    Math.max(120, window.innerWidth - 16),
  );

  let top = rect.bottom + 4;
  if (top + estHeight > window.innerHeight - 8 && rect.top > estHeight + 8) {
    top = rect.top - 4 - estHeight;
  }
  let left = Math.max(8, rect.left);
  if (left + width > window.innerWidth - 8) {
    left = Math.max(8, window.innerWidth - width - 8);
  }
  menuPos.value = { top, left, width };
}

/** 打开/关闭菜单 */
async function toggleMenu() {
  if (props.disabled)
    return;
  open.value = !open.value;
  if (open.value) {
    positionMenu();
    const idx = props.options.findIndex(o => String(o.value) === String(props.modelValue));
    activeIndex.value = idx >= 0 ? idx : 0;
    await nextTick();
  }
}

/** 选择某项 */
function selectOption(option: AppSelectOption) {
  if (option.disabled)
    return;
  emit('update:modelValue', option.value);
  emit('change', option.value);
  open.value = false;
}

/** 键盘导航 */
function handleKeydown(event: KeyboardEvent) {
  if (props.disabled)
    return;
  if (open.value) {
    if (event.key === 'Escape') {
      open.value = false;
    }
    else if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
    }
    else if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
    }
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const opt = props.options[activeIndex.value];
      if (opt)
        selectOption(opt);
    }
  }
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === ' ' || event.key === 'Enter') {
    event.preventDefault();
    void toggleMenu();
  }
}

/** 在可选项中移动高亮 */
function moveActive(delta: number) {
  const len = props.options.length;
  if (len === 0)
    return;
  let i = activeIndex.value;
  for (let step = 0; step < len; step += 1) {
    i = (i + delta + len) % len;
    if (!props.options[i].disabled) {
      activeIndex.value = i;
      break;
    }
  }
}

/** 组件卸载清理 */
onUnmounted(() => {
  cleanupListeners();
});

/** 清理全局事件监听 */
function cleanupListeners() {
  if (outsideHandler) {
    document.removeEventListener('pointerdown', outsideHandler, true);
    outsideHandler = null;
  }
  if (posHandler) {
    window.removeEventListener('resize', posHandler);
    document.removeEventListener('scroll', posHandler, true);
    posHandler = null;
  }
}

/** 选项变化时重新定位浮层 */
watch(
  () => props.options,
  () => {
    if (open.value)
      positionMenu();
  },
);

/** 展开状态联动全局事件（点击外部关闭、滚动/缩放重定位） */
watch(open, (val) => {
  if (val) {
    outsideHandler = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.value?.contains(target))
        return;
      if (menuRef.value?.contains(target))
        return;
      open.value = false;
    };
    posHandler = () => {
      positionMenu();
    };
    document.addEventListener('pointerdown', outsideHandler, true);
    window.addEventListener('resize', posHandler);
    document.addEventListener('scroll', posHandler, true);
    positionMenu();
  }
  else {
    cleanupListeners();
  }
});

defineExpose({});
</script>

<template>
  <div class="app-select" :class="[`app-select--${size}`, { 'app-select--open': open }]">
    <button
      ref="triggerRef"
      type="button"
      class="app-select__trigger"
      :class="{ 'app-select__trigger--empty': !selected }"
      :disabled="disabled"
      :aria-expanded="open"
      aria-haspopup="listbox"
      @click="toggleMenu"
      @keydown="handleKeydown"
    >
      <span class="app-select__label">{{ display }}</span>
      <ChevronDown :size="isSm ? 12 : 14" class="app-select__chevron" />
    </button>

    <!-- Teleport 浮层：使用 ref 而非 getElementById，样式使用全局（非 scoped） -->
    <Teleport to="body">
      <div v-if="open" :id="uid" ref="menuRef" class="app-select-dropdown" role="listbox" :style="menuStyle">
        <button
          v-for="(option, index) in options"
          :key="String(option.value)"
          type="button"
          role="option"
          :aria-selected="String(option.value) === String(modelValue)"
          :disabled="option.disabled"
          class="app-select-dropdown__option"
          :class="{
            'app-select-dropdown__option--active': String(option.value) === String(modelValue),
            'app-select-dropdown__option--highlight': index === activeIndex,
          }"
          @click="selectOption(option)"
          @mouseenter="activeIndex = index"
        >
          <span class="app-select-dropdown__option-label">{{ option.label }}</span>
          <Check
            v-if="String(option.value) === String(modelValue)"
            :size="isSm ? 12 : 14"
            class="app-select-dropdown__option-check"
          />
        </button>
        <div v-if="options.length === 0" class="app-select-dropdown__empty">
          <slot name="empty">
            {{ placeholder }}
          </slot>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<!-- 触发按钮样式：scoped 限定在组件 DOM 内 -->
<style scoped>
.app-select {
  position: relative;
  display: inline-flex;
  flex: 1 1 auto;
  min-width: 0;
  max-width: 100%;
}

.app-select__trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  width: 100%;
  border: none;
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  box-shadow:
    inset 0 0 0 0.5px var(--color-border),
    var(--shadow-sm);
  cursor: pointer;
  transition:
    box-shadow var(--duration-normal) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}

.app-select__trigger:hover:not(:disabled) {
  background: var(--color-fill-hover);
}

/* 展开 / 键盘聚焦：强调色细环，柔和过渡 */
.app-select--open .app-select__trigger,
.app-select__trigger:focus-visible {
  outline: none;
  box-shadow:
    inset 0 0 0 1px var(--color-accent),
    0 0 0 3px var(--color-accent-soft);
}

.app-select__trigger:disabled {
  cursor: not-allowed;
  opacity: var(--opacity-disabled);
}

.app-select--md .app-select__trigger {
  padding: var(--space-3) var(--space-5);
  min-width: 120px;
  font-size: var(--text-base);
}

.app-select--sm .app-select__trigger {
  padding: var(--space-2) var(--space-4);
  min-width: 0;
  font-size: var(--text-sm);
}

.app-select__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  text-align: left;
}

.app-select__trigger--empty .app-select__label {
  color: var(--color-text-tertiary);
}

.app-select__chevron {
  flex-shrink: 0;
  color: var(--color-text-tertiary);
  transition: transform var(--duration-normal) var(--ease-emphasized);
}

.app-select--open .app-select__chevron {
  transform: rotate(180deg);
}
</style>

<!-- 浮层样式：非 scoped，因为 Teleport 到 body 下脱离组件 DOM -->
<!-- 使用 app-select-dropdown 前缀避免全局样式污染 -->
<style>
.app-select-dropdown {
  padding: var(--space-2);
  max-height: 240px;
  overflow-y: auto;
  background: var(--color-surface-glass);
  border-radius: var(--radius-lg);
  box-shadow:
    var(--shadow-md),
    inset 0 0 0 0.5px var(--color-surface-border);
  backdrop-filter: blur(var(--blur-lg)) saturate(1.8);
  -webkit-backdrop-filter: blur(var(--blur-lg)) saturate(1.8);
  transform-origin: top center;
  animation: app-select-fade-in var(--duration-normal) var(--ease-emphasized);
}

@keyframes app-select-fade-in {
  from {
    opacity: 0;
    transform: translateY(-4px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.app-select-dropdown__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-primary);
  font-size: var(--text-base);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-standard);
}

.app-select-dropdown__option:hover:not(:disabled),
.app-select-dropdown__option--highlight {
  background: var(--color-accent-soft);
}

.app-select-dropdown__option:disabled {
  cursor: not-allowed;
  opacity: var(--opacity-disabled);
}

.app-select-dropdown__option-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
}

.app-select-dropdown__option--active .app-select-dropdown__option-label {
  color: var(--color-accent);
  font-weight: var(--weight-medium);
}

.app-select-dropdown__option-check {
  flex-shrink: 0;
  color: var(--color-accent);
}

.app-select-dropdown__empty {
  padding: var(--space-3) var(--space-4);
  font-size: var(--text-sm);
  color: var(--color-text-tertiary);
}
</style>
