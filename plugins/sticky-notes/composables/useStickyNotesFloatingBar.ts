// @author ixxxxoooo
// 悬浮操作栏：显示/隐藏控制与鼠标感应

import type { Ref } from 'vue';
import type { StickyNoteSettings } from '../constants';
import { computed, onUnmounted, ref } from 'vue';

export interface UseStickyNotesFloatingBarOptions {
  settings: Ref<StickyNoteSettings>
  showHistory: Ref<boolean>
}

export function useStickyNotesFloatingBar(options: UseStickyNotesFloatingBarOptions) {
  const { settings, showHistory } = options;

  const isBarHovered = ref(false);
  const isMouseNearTop = ref(false);
  const showColorPicker = ref(false);
  const showSettings = ref(false);
  let hideBarTimer: ReturnType<typeof setTimeout> | null = null;

  const isFloatingBarVisible = computed(() => {
    if (!settings.value.autoHideHeader)
      return true;
    return (
      isBarHovered.value || isMouseNearTop.value || showColorPicker.value || showSettings.value || showHistory.value
    );
  });

  function clearHideBarTimer() {
    if (hideBarTimer) {
      clearTimeout(hideBarTimer);
      hideBarTimer = null;
    }
  }

  function hasOpenPopover(): boolean {
    return showColorPicker.value || showSettings.value || showHistory.value;
  }

  function onContainerMouseMove(e: MouseEvent) {
    if (e.clientY <= 38) {
      isMouseNearTop.value = true;
      clearHideBarTimer();
    }
    else if (!isBarHovered.value && !hasOpenPopover()) {
      if (!hideBarTimer) {
        hideBarTimer = setTimeout(() => {
          isMouseNearTop.value = false;
          hideBarTimer = null;
        }, 800);
      }
    }
  }

  function onContainerMouseLeave() {
    if (!isBarHovered.value && !hasOpenPopover()) {
      isMouseNearTop.value = false;
    }
  }

  function onBarMouseEnter() {
    isBarHovered.value = true;
    clearHideBarTimer();
  }

  function onBarMouseLeave() {
    isBarHovered.value = false;
    if (!isMouseNearTop.value && !hasOpenPopover()) {
      hideBarTimer = setTimeout(() => {
        isMouseNearTop.value = false;
        hideBarTimer = null;
      }, 600);
    }
  }

  function toggleColorPicker() {
    showColorPicker.value = !showColorPicker.value;
    showSettings.value = false;
  }

  function toggleSettings() {
    showSettings.value = !showSettings.value;
    showColorPicker.value = false;
  }

  function closeColorPicker() {
    showColorPicker.value = false;
  }

  function closeSettings() {
    showSettings.value = false;
  }

  function closeAllPopovers() {
    showColorPicker.value = false;
    showSettings.value = false;
  }

  function closeOtherPopovers() {
    showColorPicker.value = false;
    showSettings.value = false;
  }

  onUnmounted(() => {
    clearHideBarTimer();
  });

  return {
    isBarHovered,
    isMouseNearTop,
    showColorPicker,
    showSettings,
    isFloatingBarVisible,
    onContainerMouseMove,
    onContainerMouseLeave,
    onBarMouseEnter,
    onBarMouseLeave,
    toggleColorPicker,
    toggleSettings,
    closeColorPicker,
    closeSettings,
    closeAllPopovers,
    closeOtherPopovers,
  };
}

export type StickyNotesFloatingBarReturn = ReturnType<typeof useStickyNotesFloatingBar>;
