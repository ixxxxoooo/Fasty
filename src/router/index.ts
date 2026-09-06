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

export default router;
