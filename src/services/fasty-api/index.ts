// @author ixxxxoooo
/**
 * 统一插件 API 封装 — 类似 uTools 的 fasty 全局对象
 *
 * 所有可自动派生的 API 从 api-registry.ts（唯一真相源）自动生成，
 * 仅保留权限系统和签名特殊的方法（setSubInput / onMainPush / registerTool / on* 事件监听）手写。
 *
 * 权限系统：
 * - 敏感 API 在调用前会检查当前插件是否声明了所需权限
 * - 权限在 plugin.json 的 permissions 数组中声明
 * - 未声明权限时抛出 PermissionDeniedError
 */

export { storeImageBlob, storeImageDataUrl } from '../imageAssets';

export { createPluginDatabase } from './database';

// AI 类型与流式对话
export type { AiAbortable, AiChatOptions, AiMessage, AiStreamChunk, AiToolDef, ToolHandlers } from './fasty-ai';
// 统一 API 对象
export { fasty } from './fasty-object';

export { fasty as default } from './fasty-object';

// 权限系统
export { clearPermissionCache, getCurrentPluginId, PermissionDeniedError, setCurrentPluginId } from './permission';
