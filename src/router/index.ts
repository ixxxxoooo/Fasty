// @author ixxxxoooo
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { createRouter, createWebHashHistory } from 'vue-router';
import { useSearchStore } from '@/stores/search';
import { logger } from '@/utils/logger';
import { showRouteCover } from '@/utils/routeCover';
// Launcher / Plugin 同步导入：避免进入插件时异步 chunk 未到导致中间空帧闪白
import LauncherView from '@/views/launcher/LauncherView.vue';
import PluginView from '@/views/plugins/PluginView.vue';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'launcher',
      component: LauncherView,
    },
    {
      path: '/plugin/:pluginId',
      name: 'plugin',
      component: PluginView,
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/settings/SettingsView.vue'),
    },
    {
      path: '/screenshot-editor',
      name: 'screenshot-editor',
      component: () => import('@/views/tools/ScreenshotEditor.vue'),
    },
    {
      path: '/pin',
      name: 'pin',
      component: () => import('@/views/pin/PinView.vue'),
    },
    {
      path: '/super-panel',
      name: 'super-panel',
      component: () => import('@/views/super-panel/SuperPanelView.vue'),
    },
    {
      path: '/tray-panel',
      name: 'tray-panel',
      component: () => import('@/views/tray-panel/TrayPanelView.vue'),
    },
  ],
});

// 路由守卫：强制超级面板独立窗口永远只渲染 /super-panel，阻止任何跨页面跳转
router.beforeEach(async (to, from, next) => {
  try {
    const win = getCurrentWebviewWindow();
    if (win.label === 'super-panel' && to.path !== '/super-panel') {
      next(false);
      return;
    }
    if (win.label === 'tray-panel' && to.path !== '/tray-panel') {
      next(false);
      return;
    }
  }
  catch (e: unknown) {
    logger.debug('router', '超级面板路由守卫检测失败（非 Tauri 环境可忽略）', e);
  }

  // Launcher ↔ 插件切换时盖住空帧，目标页就绪后再揭开（见 routeCover）
  const toPlugin = to.path.startsWith('/plugin/');
  const fromPlugin = from.path.startsWith('/plugin/');
  const switchingIntoPlugin = toPlugin && from.path === '/';
  const switchingToLauncher = to.path === '/' && fromPlugin;
  const switchingBetweenPlugins
    = toPlugin && fromPlugin && String(to.params.pluginId ?? '') !== String(from.params.pluginId ?? '');
  if (switchingIntoPlugin || switchingToLauncher || switchingBetweenPlugins) {
    showRouteCover();
  }

  // 从插件退出返回 Launcher 时，在路由切换首帧立即清空搜索状态
  if (switchingToLauncher) {
    const searchStore = useSearchStore();
    searchStore.clearSearch();
  }

  next();
});

export default router;
