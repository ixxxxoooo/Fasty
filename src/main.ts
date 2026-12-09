import { createPinia } from 'pinia';
// @author ixxxxoooo
import { createApp } from 'vue';
import App from './App.vue';
import i18n, { setLocale } from './locales';
import router from './router';
import { applyBootThemeEarly, resolveBootLocale } from './utils/bootCache';
import { setupDesktopInteraction } from './utils/desktopInteraction';
import { logger } from './utils/logger';
import './assets/main.css';

// 同步应用缓存主题，早于 Vue 挂载，降低首次唤起白闪
applyBootThemeEarly();

// 开发环境与生产环境统一：彻底禁用 WebView 默认右键菜单、刷新与检查元素快捷键
setupDesktopInteraction();

const app = createApp(App);

// Vue 全局错误捕获 — 防止插件运行时异常导致白屏（AGENTS.md 第 10 节）
app.config.errorHandler = (err, instance, info) => {
  const componentName = instance?.$options?.name || instance?.$options?.__name || '未知组件';
  logger.error('Vue', `组件 [${componentName}] 发生未捕获错误 (${info})`, err);
};

app.config.warnHandler = (msg, instance, trace) => {
  const componentName = instance?.$options?.name || instance?.$options?.__name || '未知组件';
  logger.warn('Vue', `组件 [${componentName}] 警告: ${msg}`, trace);
};

app.use(createPinia());
app.use(i18n);
app.use(router);

/** 挂载前先对齐首屏语言（取启动缓存 / 系统语言），避免先渲染英文再切换中文的闪烁 */
async function bootstrap(): Promise<void> {
  await setLocale(resolveBootLocale());
  app.mount('#app');
}

void bootstrap();
