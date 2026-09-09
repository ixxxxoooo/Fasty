// @author ixxxxoooo
// 插件上下文菜单与运行时设置

import type { Ref } from 'vue';
import type { MenuItem } from '@/components/plugin/PluginContextMenu.vue';
import type { usePluginRuntimeSettings } from '@/composables/usePluginRuntimeSettings';
import { computed, ref } from 'vue';

type RtSettings = ReturnType<typeof usePluginRuntimeSettings>;

interface UsePluginMenuOptions {
  isStandalone: Ref<boolean>
  rtSettings: RtSettings
  t: (key: string) => string
  detachToNewWindow: () => Promise<void>
  exitToBackground: () => Promise<void>
  stopRunning: () => Promise<void>
}

export function usePluginMenu(options: UsePluginMenuOptions) {
  const { isStandalone, rtSettings, t, detachToNewWindow, exitToBackground, stopRunning } = options;

  /** 菜单按钮引用（定位锚点） */
  const menuBtnRef = ref<HTMLButtonElement | null>(null);
  /** 菜单是否可见 */
  const menuVisible = ref(false);
  /** 关于弹窗是否可见 */
  const aboutVisible = ref(false);

  /** 切换菜单显示 */
  function toggleMenu() {
    menuVisible.value = !menuVisible.value;
  }

  /** 构建菜单项列表 */
  const menuItems = computed<MenuItem[]>(() => [
    {
      id: 'detach',
      label: t('pluginMenu.detachWindow'),
      shortcut: '⌘D',
      disabled: isStandalone.value,
    },
    {
      id: 'about',
      label: t('pluginMenu.aboutPlugin'),
    },
    {
      id: 'plugin-settings',
      label: t('pluginMenu.pluginSettings'),
      children: [
        {
          id: 'auto_detach',
          label: t('pluginMenu.autoDetach'),
          checked: rtSettings.autoDetach.value,
        },
        {
          id: 'exit_kill',
          label: t('pluginMenu.exitKill'),
          checked: rtSettings.exitKill.value,
        },
        {
          id: 'auto_start',
          label: t('pluginMenu.autoStart'),
          checked: rtSettings.autoStart.value,
        },
        {
          id: 'allow_push',
          label: t('pluginMenu.allowPush'),
          checked: rtSettings.allowPush.value,
        },
      ],
    },
    { id: 'sep1', label: '', separator: true },
    {
      id: 'exit-bg',
      label: t('pluginMenu.exitToBackground'),
    },
    {
      id: 'stop',
      label: t('pluginMenu.stopRunning'),
    },
  ]);

  /** 处理菜单项选择 */
  async function onMenuSelect(id: string) {
    switch (id) {
      case 'detach':
        if (!isStandalone.value)
          void detachToNewWindow();
        break;
      case 'about':
        menuVisible.value = false;
        aboutVisible.value = true;
        break;
      case 'exit-bg':
        void exitToBackground();
        break;
      case 'stop':
        void stopRunning();
        break;
      // 子菜单切换项
      case 'auto_detach':
      case 'exit_kill':
      case 'auto_start':
      case 'allow_push':
        void rtSettings.toggle(id);
        break;
      default:
        break;
    }
  }

  return {
    menuBtnRef,
    menuVisible,
    aboutVisible,
    menuItems,
    toggleMenu,
    onMenuSelect,
  };
}
