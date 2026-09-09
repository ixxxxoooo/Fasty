// @author ixxxxoooo
// AI 设置区块 — 服务商、模型拉取与自定义服务商管理

import type { ComputedRef, Ref } from 'vue';
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import type { CustomAiProvider } from '@/stores/settings';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';

interface OfficialAiProvider {
  id: string
  name: string
  defaultBaseUrl: string
  defaultModel: string
  models: Array<{ value: string, label: string }>
  needsKey: boolean
}

/** 官方 AI 服务商预设配置 */
const OFFICIAL_PROVIDERS: Record<string, OfficialAiProvider> = {
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek (深度求索)',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4-pro',
    models: [
      { value: 'deepseek-v4-pro', label: 'DeepSeek-V4 Pro (最新旗舰推理)' },
      { value: 'deepseek-v4-flash', label: 'DeepSeek-V4 Flash (最新极速轻量)' },
      { value: 'deepseek-chat', label: 'DeepSeek-V3 (通用对话)' },
      { value: 'deepseek-reasoner', label: 'DeepSeek-R1 (深度思考)' },
    ],
    needsKey: true,
  },
  openai: {
    id: 'openai',
    name: 'OpenAI',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-5-omni',
    models: [
      { value: 'gpt-5-omni', label: 'GPT-5 Omni (最新全模态旗舰)' },
      { value: 'o3-mini', label: 'o3-mini (高效推理思考)' },
      { value: 'gpt-4.5', label: 'GPT-4.5 (高阶知识与编码)' },
      { value: 'gpt-4o', label: 'GPT-4o (经典全能)' },
    ],
    needsKey: true,
  },
  anthropic: {
    id: 'anthropic',
    name: 'Anthropic Claude',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-7-sonnet-latest',
    models: [
      { value: 'claude-3-7-sonnet-latest', label: 'Claude 3.7 Sonnet (最新混合思考)' },
      { value: 'claude-3-5-sonnet-latest', label: 'Claude 3.5 Sonnet (高智表现)' },
      { value: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku (极速响应)' },
      { value: 'claude-3-opus-latest', label: 'Claude 3 Opus (专业长文)' },
    ],
    needsKey: true,
  },
  ollama: {
    id: 'ollama',
    name: 'Ollama (本地运行)',
    defaultBaseUrl: 'http://localhost:11434/v1',
    defaultModel: 'deepseek-v4-flash',
    models: [
      { value: 'deepseek-v4-flash', label: 'DeepSeek-V4 Flash (本地极速推理)' },
      { value: 'llama3.3:latest', label: 'Llama 3.3' },
      { value: 'qwen2.5:latest', label: 'Qwen 2.5' },
      { value: 'mistral-small:latest', label: 'Mistral Small' },
    ],
    needsKey: false,
  },
};

export interface UseAiSettingsReturn {
  settingsStore: ReturnType<typeof useSettingsStore>
  aiProviderOptions: ComputedRef<AppSelectOption[]>
  isOfficialProvider: ComputedRef<boolean>
  currentOfficialProvider: ComputedRef<OfficialAiProvider | null>
  handleAiProviderChange: (newProvider: string) => Promise<void>
  isFetchingModels: Ref<boolean>
  fetchModelMsg: Ref<string>
  showApiKey: Ref<boolean>
  showCustomModal: Ref<boolean>
  editingProvider: Ref<CustomAiProvider | null>
  providerForm: Ref<{
    name: string
    baseUrl: string
    apiKey: string
    defaultModel: string
    modelsText: string
  }>
  openCustomModal: (provider?: CustomAiProvider) => void
  saveCustomProviderForm: () => Promise<void>
  handleDeleteCustomProvider: (id: string) => Promise<void>
  handleFetchModels: () => Promise<void>
}

export function useAiSettings(): UseAiSettingsReturn {
  const { t } = useI18n();
  const settingsStore = useSettingsStore();

  /** AI 供应商下拉选项（合并官方与用户自定义服务商） */
  const aiProviderOptions = computed<AppSelectOption[]>(() => {
    const list: AppSelectOption[] = [
      { value: 'deepseek', label: t('settings.ai.providers.deepseek') },
      { value: 'openai', label: t('settings.ai.providers.openai') },
      { value: 'anthropic', label: t('settings.ai.providers.anthropic') },
      { value: 'ollama', label: t('settings.ai.providers.ollama') },
    ];

    if (settingsStore.aiCustomProviders.length > 0) {
      for (const cp of settingsStore.aiCustomProviders) {
        list.push({
          value: cp.id,
          label: `${cp.name} (${t('settings.ai.customProviders')})`,
        });
      }
    }

    return list;
  });

  const isOfficialProvider = computed(() => {
    return settingsStore.aiProvider in OFFICIAL_PROVIDERS;
  });

  const currentOfficialProvider = computed(() => {
    return OFFICIAL_PROVIDERS[settingsStore.aiProvider] ?? null;
  });

  /** 动态拉取模型状态 */
  const isFetchingModels = ref(false);
  const fetchModelMsg = ref('');
  const fetchedModels = ref<Array<{ id: string, name: string }>>([]);

  /** API Key 明文切换显示状态 */
  const showApiKey = ref(false);

  /** 自定义服务商管理弹窗 */
  const showCustomModal = ref(false);
  const editingProvider = ref<CustomAiProvider | null>(null);
  const providerForm = ref({
    name: '',
    baseUrl: '',
    apiKey: '',
    defaultModel: '',
    modelsText: '',
  });

  /** 切换服务商时自动适配模型与端点 */
  async function handleAiProviderChange(newProvider: string): Promise<void> {
    await settingsStore.updateSetting('ai_provider', newProvider);

    fetchedModels.value = [];
    fetchModelMsg.value = '';

    if (newProvider in OFFICIAL_PROVIDERS) {
      const official = OFFICIAL_PROVIDERS[newProvider];
      await settingsStore.updateSetting('ai_base_url', '');
      await settingsStore.updateSetting('ai_model', official.defaultModel);
    }
    else {
      const custom = settingsStore.aiCustomProviders.find(p => p.id === newProvider);
      if (custom) {
        await settingsStore.updateSetting('ai_base_url', custom.baseUrl);
        if (custom.defaultModel) {
          await settingsStore.updateSetting('ai_model', custom.defaultModel);
        }
        else if (custom.models && custom.models.length > 0) {
          await settingsStore.updateSetting('ai_model', custom.models[0]);
        }
        if (custom.apiKey) {
          await settingsStore.updateSetting('ai_api_key', custom.apiKey);
        }
      }
    }
  }

  async function handleFetchModels(): Promise<void> {
    if (isFetchingModels.value)
      return;
    isFetchingModels.value = true;
    fetchModelMsg.value = '';
    try {
      const list = await fasty.ai.getModels();
      if (Array.isArray(list) && list.length > 0) {
        fetchedModels.value = list.map((m: { id?: string, name?: string }) => ({
          id: m.id || m.name || '',
          name: m.name || m.id || '',
        }));
        fetchModelMsg.value = t('settings.ai.fetchModelsSuccess', { count: list.length });
      }
      else {
        fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
      }
    }
    catch (e: unknown) {
      logger.warn('settings', '拉取 AI 模型列表失败', e);
      fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
    }
    finally {
      isFetchingModels.value = false;
    }
  }

  function openCustomModal(provider?: CustomAiProvider): void {
    if (provider) {
      editingProvider.value = provider;
      providerForm.value = {
        name: provider.name,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey || '',
        defaultModel: provider.defaultModel || '',
        modelsText: (provider.models || []).join(', '),
      };
    }
    else {
      editingProvider.value = null;
      providerForm.value = {
        name: '',
        baseUrl: '',
        apiKey: '',
        defaultModel: '',
        modelsText: '',
      };
    }
    showCustomModal.value = true;
  }

  async function saveCustomProviderForm(): Promise<void> {
    if (!providerForm.value.name.trim() || !providerForm.value.baseUrl.trim())
      return;

    const models = providerForm.value.modelsText
      .split(/[,\n]/)
      .map(s => s.trim())
      .filter(Boolean);

    const id = editingProvider.value ? editingProvider.value.id : `custom_${Date.now()}`;
    const defaultModel = providerForm.value.defaultModel.trim() || (models.length > 0 ? models[0] : '');

    const provider: CustomAiProvider = {
      id,
      name: providerForm.value.name.trim(),
      baseUrl: providerForm.value.baseUrl.trim(),
      apiKey: providerForm.value.apiKey.trim() || undefined,
      defaultModel,
      models,
    };

    await settingsStore.saveCustomProvider(provider);
    if (!editingProvider.value || settingsStore.aiProvider === id) {
      await handleAiProviderChange(id);
    }
    showCustomModal.value = false;
  }

  async function handleDeleteCustomProvider(id: string): Promise<void> {
    if (confirm(t('settings.ai.deleteConfirm'))) {
      await settingsStore.deleteCustomProvider(id);
    }
  }

  return {
    settingsStore,
    aiProviderOptions,
    isOfficialProvider,
    currentOfficialProvider,
    handleAiProviderChange,
    isFetchingModels,
    fetchModelMsg,
    showApiKey,
    showCustomModal,
    editingProvider,
    providerForm,
    openCustomModal,
    saveCustomProviderForm,
    handleDeleteCustomProvider,
    handleFetchModels,
  };
}
