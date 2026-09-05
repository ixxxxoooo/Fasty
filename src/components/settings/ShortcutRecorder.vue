<!-- @author ygw -->
<!-- 快捷键录制组件 — 点击后捕获按键组合，输出 Tauri accelerator 格式（如 Command+Shift+K） -->
<script setup lang="ts">
import { ref, onUnmounted, computed } from 'vue';
import { X } from 'lucide-vue-next';
import { formatShortcut } from '@/composables/useKeyboard';

const props = withDefaults(
  defineProps<{
    /** 当前快捷键（Tauri accelerator 或规范化格式） */
    modelValue: string;
    /** 空值占位文本 */
    placeholder?: string;
    /** 是否允许清除 */
    allowClear?: boolean;
    /** 是否禁用 */
    disabled?: boolean;
  }>(),
  {
    placeholder: '未设置',
    allowClear: false,
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
}>();

/** 是否正在录制 */
const recording = ref(false);
/** 录制过程中的修饰键提示 */
const pendingTokens = ref<string[]>([]);

/** 显示文本 */
const display = computed(() => {
  if (recording.value) {
    return pendingTokens.value.length > 0
      ? formatShortcut(pendingTokens.value.join('+'))
      : '按下快捷键组合...';
  }
  return props.modelValue ? formatShortcut(props.modelValue) : props.placeholder;
});

/** 结束录制并清理监听 */
function stopRecording() {
  recording.value = false;
  pendingTokens.value = [];
  window.removeEventListener('keydown', onKeyDown, true);
}

/** 将事件按键转为 Tauri accelerator 组合（无合法主键或缺少修饰键返回 null） */
function eventToCombo(event: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (event.metaKey) mods.push('Command');
  if (event.ctrlKey) mods.push('Control');
  if (event.altKey) mods.push('Option');
  if (event.shiftKey) mods.push('Shift');

  const key = keyToken(event.key);
  if (!key) return null;

  const hasRequiredMod = mods.some((m) => m === 'Command' || m === 'Control' || m === 'Option');
  if (!hasRequiredMod) return null;

  return [...mods, key].join('+');
}

/** 将 DOM key 名称映射为 Tauri 快捷键主键，纯修饰键返回 null */
function keyToken(key: string): string | null {
  switch (key) {
    case 'Meta':
    case 'Control':
    case 'Alt':
    case 'Shift':
      return null;
    case ' ':
      return 'Space';
    case 'Enter':
      return 'Enter';
    case 'Escape':
      return 'Escape';
    case 'Tab':
      return 'Tab';
    case 'Backspace':
      return 'Backspace';
    case 'Delete':
      return 'Delete';
    case 'ArrowUp':
      return 'Up';
    case 'ArrowDown':
      return 'Down';
    case 'ArrowLeft':
      return 'Left';
    case 'ArrowRight':
      return 'Right';
    case 'Home':
      return 'Home';
    case 'End':
      return 'End';
    case 'PageUp':
      return 'PageUp';
    case 'PageDown':
      return 'PageDown';
    case 'Insert':
      return 'Insert';
    default:
      if (/^F\d{1,2}$/i.test(key)) return key.toUpperCase();
      if (key.length === 1) return /[a-z]/i.test(key) ? key.toUpperCase() : key;
      return null;
  }
}

/**
 * 录制中的按键处理
 * @param event 键盘事件
 */
function onKeyDown(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();

  // 未按下主键时仅按 Esc 取消录制
  if (event.key === 'Escape' && pendingTokens.value.length === 0) {
    stopRecording();
    return;
  }

  const combo = eventToCombo(event);
  if (combo) {
    emit('update:modelValue', combo);
    stopRecording();
    return;
  }

  // 仅修饰键：更新实时提示，继续等待主键
  const mods: string[] = [];
  if (event.metaKey) mods.push('Command');
  if (event.ctrlKey) mods.push('Control');
  if (event.altKey) mods.push('Option');
  if (event.shiftKey) mods.push('Shift');
  pendingTokens.value = mods;
}

/** 开始录制 */
function startRecording() {
  if (props.disabled || recording.value) return;
  recording.value = true;
  pendingTokens.value = [];
  window.addEventListener('keydown', onKeyDown, true);
}

/** 清除快捷键 */
function clearShortcut() {
  if (props.disabled) return;
  emit('update:modelValue', '');
}

/** 阻止点击后的默认行为（避免焦点丢失后首个按键丢失） */
function handleMousedown(event: MouseEvent) {
  event.preventDefault();
}

onUnmounted(() => {
  if (recording.value) {
    window.removeEventListener('keydown', onKeyDown, true);
  }
});
</script>

<template>
  <div class="shortcut-recorder">
    <button
      type="button"
      class="recorder-btn"
      :class="{ recording }"
      :disabled="disabled"
      @mousedown="handleMousedown"
      @click="startRecording"
    >
      <kbd class="recorder-keys">{{ display }}</kbd>
    </button>
    <button
      v-if="allowClear && modelValue"
      type="button"
      class="clear-btn"
      :disabled="disabled"
      title="清除快捷键"
      @click="clearShortcut"
    >
      <X :size="12" />
    </button>
  </div>
</template>

<style scoped>
.shortcut-recorder {
  display: flex;
  align-items: center;
  gap: 6px;
}

.recorder-btn {
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}

.recorder-btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.recorder-keys {
  display: inline-block;
  padding: 4px 10px;
  font-size: 12px;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  background: var(--color-bg-tertiary);
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  transition: border-color 0.15s ease, background 0.15s ease;
  white-space: nowrap;
}

.recorder-btn:hover .recorder-keys {
  border-color: var(--color-accent);
}

.recorder-btn.recording .recorder-keys {
  border-color: var(--color-accent);
  color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-tertiary));
}

.clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.clear-btn:hover:not(:disabled) {
  color: var(--color-error);
  background: color-mix(in srgb, var(--color-error) 10%, transparent);
}

.clear-btn:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
</style>