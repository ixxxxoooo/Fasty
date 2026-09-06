// @author ixxxxoooo
import { createRouter, createWebHashHistory } from 'vue-router';

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'launcher',
      component: () => import('@/views/launcher/LauncherView.vue'),
    },
    {
      path: '/plugin/:pluginId',
      name: 'plugin',
      component: () => import('@/views/plugins/PluginView.vue'),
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
  ],
});

// 路由守卫：强制超级面板独立窗口永远只渲染 /super-panel，阻止任何跨页面跳转
router.beforeEach(async (to, _from, next) => {
  try {
    const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
    const win = getCurrentWebviewWindow();
    if (win.label === 'super-panel' && to.path !== '/super-panel') {
      next(false);
      return;
    }
  } catch {
    // 非 Tauri 环境直接放行
  }
  next();
});

export default router;
