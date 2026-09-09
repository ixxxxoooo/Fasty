// @author ixxxxoooo
// 快捷键录制逻辑 — 使用 event.code 避免 Option+字母变成特殊字符

import type { Ref } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { computed, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatShortcut } from '@/composables/useKeyboard';
import { logger } from '@/utils/logger';

export interface UseShortcutRecorderOptions {
  modelValue: Ref<string>
  placeholder?: Ref<string | undefined>
  disabled?: Ref<boolean> | boolean
  onUpdate: (value: string) => void
  onRecordingChange?: (recording: boolean) => void
}

/**
 * 从 KeyboardEvent 解析主键 — 优先 event.code，避免 macOS Option 产生 å/œ 等字符
 */
function keyTokenFromEvent(event: KeyboardEvent): string | null {
  const code = event.code;

  if (/^Key[A-Z]$/.test(code))
    return code.slice(3);
  if (/^Digit\d$/.test(code))
    return code.slice(5);
  if (/^Numpad\d$/.test(code))
    return code.slice(6);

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

export function useShortcutRecorder(options: UseShortcutRecorderOptions) {
  const { t } = useI18n();
  const recording = ref(false);
  const pendingTokens = ref<string[]>([]);

  const isDisabled = computed(() => {
    const d = options.disabled;
    return typeof d === 'boolean' ? d : (d?.value ?? false);
  });

  const display = computed(() => {
    if (recording.value) {
      return pendingTokens.value.length > 0
        ? formatShortcut(pendingTokens.value.join('+'))
        : t('settings.shortcuts.pressKeys');
    }
    return options.modelValue.value
      ? formatShortcut(options.modelValue.value)
      : (options.placeholder?.value ?? t('settings.shortcuts.record'));
  });

  async function setSuspended(suspended: boolean) {
    try {
      await invoke('set_shortcuts_suspended', { suspended });
    }
    catch (e: unknown) {
      logger.debug('shortcutRecorder', '注册全局快捷键拦截失败（非 Tauri 环境可忽略）', e);
    }
  }

  function stopRecording() {
    if (!recording.value)
      return;
    recording.value = false;
    pendingTokens.value = [];
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', onBlur, true);
    void setSuspended(false);
    options.onRecordingChange?.(false);
  }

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
      options.onUpdate(combo);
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

  function onBlur() {
    stopRecording();
  }

  async function startRecording() {
    if (isDisabled.value || recording.value)
      return;
    recording.value = true;
    pendingTokens.value = [];
    options.onRecordingChange?.(true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur, true);
    await setSuspended(true);
  }

  function clearShortcut() {
    if (isDisabled.value)
      return;
    options.onUpdate('');
  }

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

  return {
    recording,
    display,
    startRecording,
    clearShortcut,
    handleMousedown,
  };
}
