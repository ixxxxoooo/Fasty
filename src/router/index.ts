// @author ygw
import { createRouter, createWebHistory } from 'vue-router';

const router = createRouter({
  history: createWebHistory(),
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
  ],
});

export default router;
