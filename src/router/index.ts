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
      path: '/tool/:toolId',
      name: 'tool',
      component: () => import('@/views/tools/ToolView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/settings/SettingsView.vue'),
    },
  ],
});

export default router;
