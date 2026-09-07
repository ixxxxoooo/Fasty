<!-- @author ixxxxoooo -->
<!-- 快捷键录制 — 使用 event.code 避免 Option+字母变成特殊字符；录制时挂起全局快捷键 -->
<script setup lang="ts">
import { invoke } from '@tauri-apps/api/core';
import { X } from 'lucide-vue-next';
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatShortcut } from '@/composables/useKeyboard';

const props = withDefaults(
  defineProps<{
    /** 当前快捷键（Tauri accelerator 或规范化格式） */
    modelValue: string
    /** 空值占位文本 */
    placeholder?: string
    /** 是否允许清除 */
    allowClear?: boolean
    /** 是否禁用 */
    disabled?: boolean
    /** 紧凑样式 */
    compact?: boolean
  }>(),
  {
    allowClear: false,
    disabled: false,
    compact: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'recording-change', value: boolean): void
}>();

const { t } = useI18n();

/** 是否正在录制 */
const recording = ref(false);
/** 录制过程中的修饰键提示 */
const pendingTokens = ref<string[]>([]);

/** 显示文本 */
const display = computed(() => {
  if (recording.value) {
    return pendingTokens.value.length > 0
      ? formatShortcut(pendingTokens.value.join('+'))
      : t('settings.shortcuts.pressKeys');
  }
  return props.modelValue ? formatShortcut(props.modelValue) : (props.placeholder ?? t('settings.shortcuts.record'));
});

/** 挂起/恢复全局快捷键（避免录制时旧绑定生效） */
async function setSuspended(suspended: boolean) {
  try {
    await invoke('set_shortcuts_suspended', { suspended });
  }
  catch {
    // 非 Tauri 环境忽略
  }
}

/** 结束录制并清理监听 */
function stopRecording() {
  if (!recording.value)
    return;
  recording.value = false;
  pendingTokens.value = [];
  window.removeEventListener('keydown', onKeyDown, true);
  window.removeEventListener('blur', onBlur, true);
  void setSuspended(false);
  emit('recording-change', false);
}

/**
 * 从 KeyboardEvent 解析主键 — 优先 event.code，避免 macOS Option 产生 å/œ 等字符
 * @param event 键盘事件
 */
function keyTokenFromEvent(event: KeyboardEvent): string | null {
  const code = event.code;

  // 字母：KeyA → A（不受 Option 死键影响）
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }
  // 数字行：Digit0-9
  if (/^Digit\d$/.test(code)) {
    return code.slice(5);
  }
  // 小键盘数字
  if (/^Numpad\d$/.test(code)) {
    return code.slice(6);
  }

  switch (code) {
    case 'Space':
      return 'Space';
    case 'Enter':
    case 'NumpadEnter':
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
    case 'Minus':
    case 'NumpadSubtract':
      return '-';
    case 'Equal':
    case 'NumpadAdd':
      return '=';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Semicolon':
      return ';';
    case 'Quote':
      return '\'';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    case 'Backslash':
      return '\\';
    case 'Backquote':
      return '`';
    default:
      break;
  }

  if (/^F\d{1,2}$/i.test(code))
    return code.toUpperCase();

  // 修饰键本身不算主键
  if (
    code === 'MetaLeft'
    || code === 'MetaRight'
    || code === 'ControlLeft'
    || code === 'ControlRight'
    || code === 'AltLeft'
    || code === 'AltRight'
    || code === 'ShiftLeft'
    || code === 'ShiftRight'
  ) {
    return null;
  }

  // 最后兜底：仅接受 ASCII 字母数字
  const k = event.key;
  if (k.length === 1 && /[a-z0-9]/i.test(k))
    return k.toUpperCase();
  return null;
}

/** 将事件按键转为 Tauri accelerator 组合 */
function eventToCombo(event: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (event.metaKey)
    mods.push('Command');
  if (event.ctrlKey)
    mods.push('Control');
  if (event.altKey)
    mods.push('Option');
  if (event.shiftKey)
    mods.push('Shift');

  const key = keyTokenFromEvent(event);
  if (!key)
    return null;

  const hasRequiredMod = mods.some(m => m === 'Command' || m === 'Control' || m === 'Option');
  if (!hasRequiredMod)
    return null;

  return [...mods, key].join('+');
}

/**
 * 录制中的按键处理
 * @param event 键盘事件
 */
function onKeyDown(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();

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

  const mods: string[] = [];
  if (event.metaKey)
    mods.push('Command');
  if (event.ctrlKey)
    mods.push('Control');
  if (event.altKey)
    mods.push('Option');
  if (event.shiftKey)
    mods.push('Shift');
  pendingTokens.value = mods;
}

/** 窗口失焦时取消录制并恢复快捷键 */
function onBlur() {
  stopRecording();
}

/** 开始录制 — 先挂监听再挂起全局快捷键，避免 await 期间按键丢失 */
async function startRecording() {
  if (props.disabled || recording.value)
    return;
  recording.value = true;
  pendingTokens.value = [];
  emit('recording-change', true);
  // 必须先注册监听：setSuspended 的 invoke 可能较慢，否则首击按键会丢
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', onBlur, true);
  await setSuspended(true);
}

/** 清除快捷键 */
function clearShortcut() {
  if (props.disabled)
    return;
  emit('update:modelValue', '');
}

/** 阻止点击后的默认行为 */
function handleMousedown(event: MouseEvent) {
  event.preventDefault();
}

onUnmounted(() => {
  if (recording.value) {
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur, true);
    void setSuspended(false);
  }
});
</script>

<template>
  <div class="shortcut-recorder" :class="{ compact }">
    <button
      type="button"
      class="recorder-btn"
      :class="{ recording, filled: !!modelValue }"
      :disabled="disabled"
      @mousedown="handleMousedown"
      @click="startRecording"
    >
      <span class="recorder-keys">{{ display }}</span>
    </button>
    <button
      v-if="allowClear && modelValue"
      type="button"
      class="clear-btn"
      :disabled="disabled"
      :title="$t('settings.shortcuts.clearShortcut')"
      @click="clearShortcut"
    >
      <X :size="11" />
    </button>
  </div>
</template>

<style scoped>
.shortcut-recorder {
  display: flex;
  align-items: center;
  gap: 4px;
}

.recorder-btn {
  min-width: 108px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  background: var(--color-bg-primary);
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background 0.12s ease;
}

.recorder-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.recorder-btn.filled {
  background: var(--color-bg-tertiary);
}

.recorder-btn.recording {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
}

.recorder-btn:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.recorder-keys {
  display: block;
  font-size: 11px;
  font-family: var(--font-mono);
  color: var(--color-text-primary);
  white-space: nowrap;
  text-align: center;
}

.recorder-btn.recording .recorder-keys {
  color: var(--color-accent);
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
  border-radius: 4px;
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
