import type { CustomAiProvider } from '../settings';
import { createPinia, setActivePinia } from 'pinia';
// @author ixxxxoooo
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '../settings';

vi.mock('@/services/tauri', () => ({
  getAllSettings: vi.fn().mockResolvedValue([]),
  setSetting: vi.fn().mockResolvedValue(undefined),
  setLauncherShortcut: vi.fn().mockResolvedValue('Option+Space'),
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn().mockResolvedValue(undefined),
}));

describe('useSettingsStore AI & Custom Providers', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('默认 AI 配置应正确初始化', () => {
    const store = useSettingsStore();
    expect(store.aiEnabled).toBe(false);
    expect(store.aiProvider).toBe('openai');
    expect(store.aiReasoningEnabled).toBe(true);
    expect(store.aiCustomProviders).toEqual([]);
  });

  it('支持保存、更新和删除自定义 AI 服务商', async () => {
    const store = useSettingsStore();
    const customProvider: CustomAiProvider = {
      id: 'custom-siliconflow',
      name: 'SiliconFlow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: 'sk-test',
      defaultModel: 'deepseek-ai/DeepSeek-V3',
      models: ['deepseek-ai/DeepSeek-V3', 'deepseek-ai/DeepSeek-R1'],
    };

    await store.saveCustomProvider(customProvider);
    expect(store.aiCustomProviders).toHaveLength(1);
    expect(store.aiCustomProviders[0].name).toBe('SiliconFlow');

    // 更新同一个自定义服务商
    await store.saveCustomProvider({
      ...customProvider,
      name: 'SiliconFlow Pro',
    });
    expect(store.aiCustomProviders).toHaveLength(1);
    expect(store.aiCustomProviders[0].name).toBe('SiliconFlow Pro');

    // 删除自定义服务商
    await store.deleteCustomProvider('custom-siliconflow');
    expect(store.aiCustomProviders).toHaveLength(0);
  });
});
