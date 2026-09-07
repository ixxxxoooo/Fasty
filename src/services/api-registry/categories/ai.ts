// @author ixxxxoooo
/** AI API */
import type { ApiDefinition, SdkMethodMeta } from '../types';

export const aiApi: Record<string, ApiDefinition> = {
  'ai.chat': {
    invoke: 'ai_chat',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (options: {
      messages: unknown[]
      model?: string
      tools?: unknown[]
      maxTokens?: number
      temperature?: number
    }) => ({
      messages: options.messages,
      model: options.model,
      tools: options.tools,
      maxTokens: options.maxTokens,
      temperature: options.temperature,
    }),
  },
  'ai.getModels': {
    invoke: 'ai_get_models',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: () => ({}),
  },
  'ai.getConfig': {
    invoke: 'ai_get_config',
    mapArgs: () => ({}),
  },
  'ai.abort': {
    invoke: 'ai_abort',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (requestId: string) => ({ requestId }),
  },
  'ai.imageGenerate': {
    invoke: 'ai_image_generate',
    permission: 'ai',
    injectPluginId: true,
    mapArgs: (prompt: string, size?: string) => ({ prompt, size }),
  },
};

export const aiSdkMethods: SdkMethodMeta[] = [
  { method: 'ai.chat', path: 'ai.chat', params: ['options'] },
  { method: 'ai.getModels', path: 'ai.getModels', params: [] },
  { method: 'ai.getConfig', path: 'ai.getConfig', params: [] },
  { method: 'ai.abort', path: 'ai.abort', params: ['requestId'] },
  { method: 'ai.imageGenerate', path: 'ai.imageGenerate', params: ['prompt', 'size'] },
];
