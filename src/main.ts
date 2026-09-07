// @author ixxxxoooo
import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import i18n from './locales';
import './assets/main.css';
import { applyBootThemeEarly } from './utils/bootCache';

// 同步应用缓存主题，早于 Vue 挂载，降低首次唤起白闪
applyBootThemeEarly();

// 生产环境禁用右键菜单（含开发者工具项），输入框/文本域内保留系统菜单以便复制粘贴
if (import.meta.env.PROD) {
  document.addEventListener('contextmenu', (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, textarea, [contenteditable="true"], .cm-editor')) return;
    e.preventDefault();
  });
}

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(router);
app.mount('#app');
