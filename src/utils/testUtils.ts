import type { MountingOptions } from '@vue/test-utils';
import type { Component } from 'vue';
// @author ixxxxoooo
/**
 * 测试挂载工具 — 组件中使用 useI18n() / $t 时必须安装 i18n 插件
 *
 * 每次调用创建独立 i18n 实例，避免跨测试共享单例导致的重复安装问题。
 * 用法：import { mountWithI18n } from '@/utils/testUtils';
 */
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import enUS from '@/locales/en-US';
import zhCN from '@/locales/zh-CN';

/**
 * 带 i18n 插件的组件挂载
 *
 * @param component 待挂载的组件
 * @param options vue-test-utils mount 选项（可选）
 * @returns wrapper 实例
 */
export function mountWithI18n(component: Component, options: MountingOptions<Record<string, unknown>> = {}) {
  const i18n = createI18n({
    legacy: false,
    locale: 'zh-CN',
    fallbackLocale: 'zh-CN',
    messages: {
      'en-US': enUS,
      'zh-CN': zhCN,
    },
  });

  return mount(component, {
    ...options,
    global: {
      ...options.global,
      plugins: [i18n, ...(options.global?.plugins ?? [])],
    },
  });
}
