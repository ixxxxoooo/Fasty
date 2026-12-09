<!-- @author ixxxxoooo -->
<!-- 快捷键录制 — 使用 event.code 避免 Option+字母变成特殊字符；录制时挂起全局快捷键 -->
<script setup lang="ts">
import { X } from 'lucide-vue-next';
import { toRef } from 'vue';
import { useShortcutRecorder } from '@/composables/useShortcutRecorder';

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

const modelValueRef = toRef(props, 'modelValue');

const { recording, display, startRecording, clearShortcut, handleMousedown } = useShortcutRecorder({
  modelValue: modelValueRef,
  placeholder: toRef(props, 'placeholder'),
  disabled: toRef(props, 'disabled'),
  onUpdate: value => emit('update:modelValue', value),
  onRecordingChange: value => emit('recording-change', value),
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
  font-size: var(--text-xs);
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
