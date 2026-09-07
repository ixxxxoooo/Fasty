// @author ixxxxoooo
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import i18n from './locales';
import './assets/main.css';
import { applyBootThemeEarly } from './utils/bootCache';
import { setupDesktopInteraction } from './utils/desktopInteraction';

// 同步应用缓存主题，早于 Vue 挂载，降低首次唤起白闪
applyBootThemeEarly();

// 开发环境与生产环境统一：彻底禁用 WebView 默认右键菜单、刷新与检查元素快捷键
setupDesktopInteraction();

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(router);
app.mount('#app');
