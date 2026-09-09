// @author ixxxxoooo
// 插件数据管理 — pluginData 共享容器、进入载荷与 route query 同步

import type { ComputedRef, Ref } from 'vue';
import type { RouteLocationNormalizedLoaded } from 'vue-router';
import { emit } from '@tauri-apps/api/event';
import { computed, nextTick, provide, reactive, ref, watch } from 'vue';
import { usePluginAutoSave } from '@/composables/usePluginStorage';
import { logger } from '@/utils/logger';

/** 进入文本变化时外部插件加载器所需依赖 */
export interface EnterTextExternalDeps {
  isExternalPlugin: ComputedRef<boolean>
  pluginIframeRef: Ref<HTMLIFrameElement | null>
  loadExternalPlugin: () => Promise<void>
  hasBridge: () => boolean
  resetBridge: () => void
  externalPluginHtml: Ref<string | null>
}

export function usePluginViewData(route: RouteLocationNormalizedLoaded, pluginId: ComputedRef<string>) {
  /**
   * 插件数据共享容器 —— 用于分离窗口时携带当前数据
   * 各插件组件通过 inject('pluginData') 获取并读写
   */
  // eslint-disable-next-line ts/no-explicit-any -- pluginData 为各插件共享的动态存储容器，字段由插件自行定义
  const pluginData = reactive<Record<string, any>>({});
  provide('pluginData', pluginData);

  /**
   * 自动持久化 pluginData 到 SQLite
   * 所有通过 inject('pluginData') 读写数据的插件自动获得持久化能力
   */
  usePluginAutoSave(() => pluginId.value, pluginData);

  /** 初始命令（通过快捷键唤醒时传入具体 command） */
  const initialCommand = computed(() => (route.query.command as string) || '');
  provide('initialCommand', initialCommand);

  /** 初始内容（通过超级面板或外部跳转传入） */
  const initialContent = computed(() => (route.query.initialContent as string) || (route.query.text as string) || '');
  provide('initialContent', initialContent);

  // 监听 route.query 中的文本传参，同步给 pluginData.content
  watch(
    () => (route.query.initialContent as string) || (route.query.text as string) || '',
    (content) => {
      if (content) {
        pluginData.content = content;
      }
    },
    { immediate: true },
  );

  /** 最近一次已处理（带入 iframe / 广播）的进入文本 */
  const handledEnterText = ref('');

  /**
   * 进入文本（route.query.initialContent / text）
   * 同一插件页可能被多次进入并携带不同选区文本，需响应变化重载。
   */
  const enterText = computed(() => (route.query.initialContent as string) || (route.query.text as string) || '');

  /**
   * 将路由带入的本次进入文本重新写回 pluginData.content
   *
   * 背景：onMounted / watch(pluginId) 中的 loadPluginData 会用 SQLite 持久化数据
   * 整体覆盖 pluginData（Object.assign），可能冲掉 route.query 携带的本次选中文本
   * （超级面板/内容识别直达）。因此在数据加载完成后、插件组件挂载前，
   * 以本次进入文本为准回写 content，确保新选区文本不被历史旧值顶替。
   */
  function applyEnterTextToPluginData(): void {
    const text = (route.query.initialContent as string) || (route.query.text as string) || '';
    if (text) {
      pluginData.content = text;
    }
  }

  /**
   * 构建插件进入事件载荷（对齐 PluginEnterAction，并兼容旧版 command.data）
   */
  function buildPluginEnterPayload() {
    const text = initialContent.value || '';
    const code = initialCommand.value || '';
    const matchType = (route.query.matchType as string) || (text ? 'over' : 'text');
    const fromRaw = (route.query.from as string) || 'main';
    const from = fromRaw === 'hotkey' || fromRaw === 'redirect' ? fromRaw : 'main';

    return {
      pluginId: pluginId.value,
      code,
      type: matchType,
      payload: text || null,
      from,
      // 兼容 HTML 插件 / 旧 SDK 期望的 command.data 结构
      command: {
        code,
        type: matchType,
        data: text || null,
      },
      // 额外平铺字段，便于插件直接读取
      text: text || undefined,
      initialContent: text || undefined,
    };
  }

  /**
   * 同插件二次进入携带新文本：组件实例被复用，onMounted / watch(pluginId)
   * 均不会触发。这里监听进入文本变化：
   * - HTML 插件：销毁旧桥接并重建 iframe，让 onIframeLoad 用新载荷重建桥接；
   * - Vue 插件：广播新 plugin-enter，并保持 pluginData.content 同步。
   */
  function setupEnterTextWatcher(deps: EnterTextExternalDeps): void {
    watch(enterText, async (text) => {
      if (!text || text === handledEnterText.value)
        return;
      handledEnterText.value = text;

      // 仍为插件内部手工编辑/初次装载未完成时不重复重建
      if (!deps.isExternalPlugin.value) {
        void emit('plugin-enter', buildPluginEnterPayload());
        return;
      }

      // HTML 插件：桥接尚不存在说明初次 iframe 未装载完成，交由 onIframeLoad 处理
      if (!deps.hasBridge() && !deps.pluginIframeRef.value)
        return;

      logger.info('pluginView', `带入文本变化，重建外部插件 iframe: ${pluginId.value}`);
      deps.resetBridge();
      deps.externalPluginHtml.value = null;
      await nextTick();
      await deps.loadExternalPlugin();
      void emit('plugin-enter', buildPluginEnterPayload());
    });
  }

  return {
    pluginData,
    initialCommand,
    initialContent,
    handledEnterText,
    enterText,
    applyEnterTextToPluginData,
    buildPluginEnterPayload,
    setupEnterTextWatcher,
  };
}
