import type { Component } from 'vue';
// @author ixxxxoooo
/**
 * 插件组件动态注册表
 *
 * 使用 import.meta.glob 自动扫描 plugins/ 目录下的所有 Vue 组件，
 * 基于文件名与 plugin.json 中 main 字段的命名约定自动建立映射关系。
 *
 * 命名约定: plugin id (kebab-case) → Vue 文件名 (PascalCase)
 *   例: json-formatter → JsonFormatter.vue（plugin.json 中 main: "JsonFormatter.vue"）
 *
 * 对于不符合约定的特殊映射（如 calc-pad → Calculator），
 * 在 SPECIAL_MAPPINGS 中显式声明。
 *
 * 新增插件时只需：
 *   1. 创建 plugin.json（包含 main 字段指定 Vue 入口）
 *   2. 创建对应的 Vue 组件
 * 无需手动修改任何映射文件。
 */
import { defineAsyncComponent, h } from 'vue';
import { logger } from '@/utils/logger';

/**
 * 特殊映射：manifest id → Vue 文件名（不含 .vue 后缀）
 * 仅用于 kebab-to-PascalCase 约定无法覆盖的情况
 */
const SPECIAL_MAPPINGS: Record<string, string> = {
  'calc-pad': 'Calculator',
  'ocr': 'OcrPlugin',
};

/**
 * 排除列表：不作为插件组件加载的工具页面
 * 例如 ScreenshotEditor 是独立编辑器窗口，不是插件
 */
const EXCLUDED_COMPONENTS = new Set(['ScreenshotEditor']);

/**
 * kebab-case 转 PascalCase
 * @param str kebab-case 字符串，如 "json-formatter"
 * @returns PascalCase 字符串，如 "JsonFormatter"
 */
function kebabToPascal(str: string): string {
  return str
    .split('-')
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

/**
 * 使用 Vite import.meta.glob 懒加载所有插件 Vue 组件
 * 统一从 plugins/{id}/*.vue 目录扫描（内置插件与第三方插件同一规范）
 * 返回值类型: Record<路径, () => Promise<Module>>
 */
const toolModules = import.meta.glob<{ default: Component }>('../../plugins/*/*.vue');

/**
 * 构建：
 * 1. PascalCase 组件名 → 懒加载函数 的映射
 * 2. 插件目录 ID (kebab-case) → 懒加载函数 的映射
 */
const componentByName: Record<string, () => Promise<{ default: Component }>> = {};
const componentByDirId: Record<string, () => Promise<{ default: Component }>> = {};

for (const [path, loader] of Object.entries(toolModules)) {
  // 从路径提取目录 ID 和文件名: "../../plugins/ocr/OcrPlugin.vue" → dirId: "ocr", name: "OcrPlugin"
  const match = path.match(/\/plugins\/([^/]+)\/([^/]+)\.vue$/);
  if (!match)
    continue;
  const dirId = match[1];
  const name = match[2];
  if (EXCLUDED_COMPONENTS.has(name))
    continue;

  componentByName[name] = loader;

  // 建立目录 ID 到组件加载器的直接映射（优先命中与目录同名或 Plugin 命名的主组件）
  if (
    !componentByDirId[dirId]
    || name === SPECIAL_MAPPINGS[dirId]
    || name === kebabToPascal(dirId)
    || name.toLowerCase().includes('plugin')
  ) {
    componentByDirId[dirId] = loader;
  }
}

/**
 * 已缓存的异步组件实例，避免重复创建 defineAsyncComponent
 */
const componentCache: Record<string, Component> = {};

/**
 * 插件加载中占位（与主题同色，避免异步 chunk 加载白闪）
 */
const PluginLoadingPlaceholder = {
  name: 'PluginLoadingPlaceholder',
  render: () => h('div', { class: 'plugin-boot-placeholder' }),
};

/**
 * 根据插件 ID 获取对应的异步组件
 *
 * @param pluginId manifest 中的插件 ID（kebab-case）
 * @returns 异步组件，未找到时返回 null
 *
 * 查找顺序：
 * 1. SPECIAL_MAPPINGS 中的特殊映射（如 ocr → OcrPlugin, calc-pad → Calculator）
 * 2. 插件目录 ID 直接匹配（如 plugins/ocr/OcrPlugin.vue）
 * 3. kebab-to-PascalCase 约定（如 json-formatter → JsonFormatter）
 */
export function getPluginComponent(pluginId: string): Component | null {
  if (componentCache[pluginId])
    return componentCache[pluginId];

  // 1. 优先从 SPECIAL_MAPPINGS 查找
  let loader: (() => Promise<{ default: Component }>) | undefined;
  if (SPECIAL_MAPPINGS[pluginId]) {
    loader = componentByName[SPECIAL_MAPPINGS[pluginId]];
  }

  // 2. 其次通过插件所在目录 ID 直接匹配
  if (!loader) {
    loader = componentByDirId[pluginId];
  }

  // 3. 再次通过 PascalCase 约定匹配
  if (!loader) {
    const name = kebabToPascal(pluginId);
    loader = componentByName[name];
  }

  if (!loader)
    return null;

  const comp = defineAsyncComponent({
    loader,
    loadingComponent: PluginLoadingPlaceholder,
    delay: 0,
    timeout: 15000,
    onError(_error, retry, fail, attempts) {
      if (attempts < 2)
        retry();
      else fail();
    },
  });
  componentCache[pluginId] = comp;
  return comp;
}

/**
 * 预加载插件组件 chunk（不挂载），用于进入插件前消减白屏
 *
 * @param pluginId 插件 ID
 */
export async function preloadPluginComponent(pluginId: string): Promise<void> {
  let loader: (() => Promise<{ default: Component }>) | undefined;
  if (SPECIAL_MAPPINGS[pluginId]) {
    loader = componentByName[SPECIAL_MAPPINGS[pluginId]];
  }
  if (!loader) {
    loader = componentByDirId[pluginId];
  }
  if (!loader) {
    loader = componentByName[kebabToPascal(pluginId)];
  }
  if (!loader)
    return;
  try {
    await loader();
    getPluginComponent(pluginId);
  }
  catch (e: unknown) {
    logger.debug('pluginRegistry', `预加载插件组件失败: ${pluginId}`, e);
  }
}

/**
 * 检查指定插件是否有前端组件
 *
 * @param pluginId manifest 中的插件 ID
 * @returns true 表示有对应的 Vue 组件
 */
export function hasPluginComponent(pluginId: string): boolean {
  if (SPECIAL_MAPPINGS[pluginId] && SPECIAL_MAPPINGS[pluginId] in componentByName) {
    return true;
  }
  if (pluginId in componentByDirId) {
    return true;
  }
  const name = kebabToPascal(pluginId);
  return name in componentByName;
}

/**
 * 获取所有已注册的插件 ID 列表（有对应 Vue 组件的）
 *
 * @returns 插件 ID 数组
 */
export function getRegisteredPluginIds(): string[] {
  const ids: string[] = [];

  // 反向映射 SPECIAL_MAPPINGS
  const reverseSpecial: Record<string, string> = {};
  for (const [id, name] of Object.entries(SPECIAL_MAPPINGS)) {
    reverseSpecial[name] = id;
  }

  for (const name of Object.keys(componentByName)) {
    if (reverseSpecial[name]) {
      ids.push(reverseSpecial[name]);
    }
    else {
      // PascalCase → kebab-case
      const kebab = name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
      ids.push(kebab);
    }
  }

  return ids;
}
