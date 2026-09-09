// @author ixxxxoooo
// 超级面板键盘导航 composable — ESC、Enter、方向键与数字快捷键

import type { ComputedRef, Ref } from 'vue';
import type { ActionItem, InlineActionResult } from '@/composables/super-panel/useSuperPanelActions';
import { nextTick } from 'vue';

export interface UseSuperPanelKeyboardOptions {
  hasData: Ref<boolean>
  hasContext: ComputedRef<boolean>
  activeTab: Ref<'context' | 'dock'>
  selectedIndex: Ref<number>
  inlineAction: Ref<InlineActionResult | null>
  actionList: ComputedRef<ActionItem[]>
  configuredToolIds: Ref<string[]>
  handleReplaceOriginal: (text: string) => Promise<void>
  closePanel: () => Promise<void>
  launchQuickTool: (pluginId: string, extraQuery?: Record<string, string>) => Promise<void>
  getPluginExtraQuery: (targetPluginId: string) => Record<string, string> | undefined
}

export function useSuperPanelKeyboard(options: UseSuperPanelKeyboardOptions) {
  const {
    hasData,
    hasContext,
    activeTab,
    selectedIndex,
    inlineAction,
    actionList,
    configuredToolIds,
    handleReplaceOriginal,
    closePanel,
    launchQuickTool,
    getPluginExtraQuery,
  } = options;

  function scrollToSelected() {
    nextTick(() => {
      const el = document.querySelector('.sp-action.active');
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  function handleKeydown(e: KeyboardEvent) {
    if (!hasData.value)
      return;

    if (e.altKey && e.key === 'Enter') {
      e.preventDefault();
      if (inlineAction.value?.content && !inlineAction.value.isLoading) {
        void handleReplaceOriginal(inlineAction.value.content);
      }
      return;
    }

    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        if (hasContext.value) {
          e.preventDefault();
          activeTab.value = activeTab.value === 'context' ? 'dock' : 'context';
        }
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (activeTab.value === 'context' && selectedIndex.value < actionList.value.length - 1) {
          selectedIndex.value++;
          scrollToSelected();
        }
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (activeTab.value === 'context' && selectedIndex.value > 0) {
          selectedIndex.value--;
          scrollToSelected();
        }
        break;
      case 'Enter':
        e.preventDefault();
        if (activeTab.value === 'context' && actionList.value[selectedIndex.value]) {
          void actionList.value[selectedIndex.value].action();
        }
        break;
      case 'Escape':
        e.preventDefault();
        void closePanel();
        break;
      default:
        if (e.key >= '1' && e.key <= '9') {
          const idx = parseInt(e.key) - 1;
          if (hasContext.value && activeTab.value === 'context' && actionList.value[idx]) {
            e.preventDefault();
            void actionList.value[idx].action();
          }
          else if (activeTab.value === 'dock') {
            const toolId = configuredToolIds.value[idx];
            if (toolId) {
              e.preventDefault();
              void launchQuickTool(toolId, getPluginExtraQuery(toolId));
            }
          }
        }
        break;
    }
  }

  return { handleKeydown };
}
