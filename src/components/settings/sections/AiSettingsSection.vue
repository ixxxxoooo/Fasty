<!-- @author ixxxxoooo -->
<script setup lang="ts">
import type { AppSelectOption } from '@/components/common/AppSelect.vue';
import type { CustomAiProvider } from '@/stores/settings';
import {
  Bot,
  Brain,
  CheckCircle2,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  Hash,
  Key,
  Link,
  Plus,
  Power,
  RefreshCw,
  Thermometer,
  Trash2,
  X,
} from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AppSelect from '@/components/common/AppSelect.vue';
import { fasty } from '@/services/fasty-api';
import { useSettingsStore } from '@/stores/settings';

const { t } = useI18n();
const settingsStore = useSettingsStore();

interface OfficialAiProvider {
  id: string
  name: string
  defaultBaseUrl: string
  defaultModel: string
  models: Array<{ value: string, label: string }>
  needsKey: boolean
}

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

/** 切换服务商时自动适配模型与端点 */
async function handleAiProviderChange(newProvider: string) {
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

/** 动态拉取模型状态 */
const isFetchingModels = ref(false);
const fetchModelMsg = ref('');
const fetchedModels = ref<Array<{ id: string, name: string }>>([]);

async function handleFetchModels() {
  if (isFetchingModels.value)
    return;
  isFetchingModels.value = true;
  fetchModelMsg.value = '';
  try {
    const list = await fasty.ai.getModels();
    if (Array.isArray(list) && list.length > 0) {
      fetchedModels.value = list.map((m: any) => ({
        id: m.id || m.name,
        name: m.name || m.id,
      }));
      fetchModelMsg.value = t('settings.ai.fetchModelsSuccess', { count: list.length });
    }
    else {
      fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
    }
  }
  catch (e) {
    fetchModelMsg.value = t('settings.ai.fetchModelsFailed');
  }
  finally {
    isFetchingModels.value = false;
  }
}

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

function openCustomModal(provider?: CustomAiProvider) {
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

async function saveCustomProviderForm() {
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

async function handleDeleteCustomProvider(id: string) {
  if (confirm(t('settings.ai.deleteConfirm'))) {
    await settingsStore.deleteCustomProvider(id);
  }
}
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Bot :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.ai.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.ai.desc') }}
        </p>
      </div>
    </div>

    <div class="setting-group">
      <!-- AI 总开关 -->
      <div class="setting-row">
        <div class="setting-info">
          <Power :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.enabled') }}</span>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.aiEnabled"
            @change="
              settingsStore.updateSetting('ai_enabled', ($event.target as HTMLInputElement).checked ? 'true' : 'false')
            "
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- 深度思考模式 (Reasoning) -->
      <div class="setting-row">
        <div class="setting-info">
          <Brain :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.reasoning') }}</span>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.aiReasoningEnabled"
            @change="
              settingsStore.updateSetting(
                'ai_reasoning_enabled',
                ($event.target as HTMLInputElement).checked ? 'true' : 'false',
              )
            "
          >
          <span class="toggle-slider" />
        </label>
      </div>

      <!-- Provider 选择与自定义管理 -->
      <div class="setting-row">
        <div class="setting-info">
          <Cpu :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.provider') }}</span>
        </div>
        <div class="ai-provider-action-wrap">
          <AppSelect
            :model-value="settingsStore.aiProvider"
            :options="aiProviderOptions"
            @change="handleAiProviderChange(String($event))"
          />
          <button
            type="button"
            class="icon-btn-secondary"
            :title="$t('settings.ai.addCustomProvider')"
            @click="openCustomModal()"
          >
            <Plus :size="14" />
          </button>
        </div>
      </div>

      <!-- 已添加的自定义服务商列表卡片（如果存在） -->
      <div v-if="settingsStore.aiCustomProviders.length > 0" class="custom-providers-container">
        <div
          v-for="cp in settingsStore.aiCustomProviders"
          :key="cp.id"
          class="custom-provider-item"
          :class="{ active: settingsStore.aiProvider === cp.id }"
        >
          <div class="cp-left" @click="handleAiProviderChange(cp.id)">
            <div class="cp-title-row">
              <span class="cp-name">{{ cp.name }}</span>
              <span v-if="settingsStore.aiProvider === cp.id" class="cp-badge-active">{{
                $t('settings.ai.currentActive')
              }}</span>
            </div>
            <span class="cp-url">{{ cp.baseUrl }}</span>
            <span v-if="cp.defaultModel" class="cp-meta">{{ $t('settings.ai.defaultModelLabel') }} {{ cp.defaultModel }}</span>
          </div>
          <div class="cp-actions">
            <button class="icon-btn-ghost" :title="$t('settings.ai.editCustomProvider')" @click="openCustomModal(cp)">
              <Edit3 :size="13" />
            </button>
            <button
              class="icon-btn-ghost danger"
              :title="$t('common.delete')"
              @click="handleDeleteCustomProvider(cp.id)"
            >
              <Trash2 :size="13" />
            </button>
          </div>
        </div>
      </div>

      <!-- API Key (支持查看明文) -->
      <div class="setting-row">
        <div class="setting-info">
          <Key :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.ai.apiKey') }}</span>
            <span v-if="settingsStore.aiProvider === 'ollama'" class="setting-desc">
              {{ $t('settings.ai.noKeyHint') }}
            </span>
          </div>
        </div>
        <div class="api-key-input-wrapper">
          <input
            :type="showApiKey ? 'text' : 'password'"
            class="setting-input api-key-input"
            :value="settingsStore.aiApiKey"
            :placeholder="$t('settings.ai.apiKeyPlaceholder')"
            :disabled="settingsStore.aiProvider === 'ollama'"
            @input="settingsStore.updateSetting('ai_api_key', ($event.target as HTMLInputElement).value)"
          >
          <button
            v-if="settingsStore.aiProvider !== 'ollama'"
            type="button"
            class="api-key-toggle-btn"
            :title="showApiKey ? $t('settings.ai.hideApiKey') : $t('settings.ai.showApiKey')"
            @click="showApiKey = !showApiKey"
          >
            <EyeOff v-if="showApiKey" :size="14" />
            <Eye v-else :size="14" />
          </button>
        </div>
      </div>

      <!-- Base URL：官方服务商自动隐藏并展示轻量端点提示；自定义服务商才出现输入框 -->
      <div v-if="!isOfficialProvider" class="setting-row">
        <div class="setting-info">
          <Link :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.baseUrl') }}</span>
        </div>
        <input
          type="text"
          class="setting-input"
          :value="settingsStore.aiBaseUrl"
          :placeholder="$t('settings.ai.baseUrlPlaceholder')"
          @input="settingsStore.updateSetting('ai_base_url', ($event.target as HTMLInputElement).value)"
        >
      </div>
      <div v-else class="official-endpoint-hint">
        <CheckCircle2 :size="13" class="hint-icon" />
        <span>{{ $t('settings.ai.officialEndpoint') }} <code>{{ currentOfficialProvider?.defaultBaseUrl }}</code></span>
      </div>

      <!-- 默认模型：手写输入框 + 拉取按钮 -->
      <div class="setting-row">
        <div class="setting-info">
          <Bot :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.model') }}</span>
        </div>
        <div class="model-input-group">
          <input
            type="text"
            class="setting-input model-input-text"
            :value="settingsStore.aiModel"
            :placeholder="$t('settings.ai.modelPlaceholder')"
            @input="settingsStore.updateSetting('ai_model', ($event.target as HTMLInputElement).value)"
          >
          <!-- 拉取模型图标按钮 -->
          <button
            type="button"
            class="icon-btn-secondary fetch-icon-btn"
            :disabled="isFetchingModels"
            :title="$t('settings.ai.fetchModels')"
            @click="handleFetchModels"
          >
            <RefreshCw :size="13" :class="{ 'spin-anim': isFetchingModels }" />
          </button>
        </div>
      </div>
      <div v-if="fetchModelMsg" class="fetch-model-feedback">
        {{ fetchModelMsg }}
      </div>

      <!-- Max Tokens -->
      <div class="setting-row">
        <div class="setting-info">
          <Hash :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.maxTokens') }}</span>
        </div>
        <input
          type="number"
          class="setting-input setting-input-narrow"
          :value="settingsStore.aiMaxTokens"
          min="256"
          max="65536"
          step="256"
          @input="settingsStore.updateSetting('ai_max_tokens', ($event.target as HTMLInputElement).value)"
        >
      </div>

      <!-- Temperature -->
      <div class="setting-row">
        <div class="setting-info">
          <Thermometer :size="16" class="setting-row-icon" />
          <span class="setting-label">{{ $t('settings.ai.temperature') }}</span>
        </div>
        <div class="temp-control">
          <input
            type="range"
            class="temp-slider"
            :value="settingsStore.aiTemperature"
            min="0"
            max="1"
            step="0.1"
            @input="settingsStore.updateSetting('ai_temperature', ($event.target as HTMLInputElement).value)"
          >
          <span class="temp-value">{{ settingsStore.aiTemperature }}</span>
        </div>
      </div>
    </div>
  </section>

  <!-- 自定义服务商添加/编辑弹窗 -->
  <div v-if="showCustomModal" class="custom-modal-overlay" @click.self="showCustomModal = false">
    <div class="custom-modal-card">
      <div class="custom-modal-header">
        <h3 class="custom-modal-title">
          {{ editingProvider ? $t('settings.ai.editCustomProvider') : $t('settings.ai.addCustomProvider') }}
        </h3>
        <button class="icon-btn-ghost" @click="showCustomModal = false">
          <X :size="16" />
        </button>
      </div>

      <div class="custom-modal-body">
        <div class="modal-field">
          <label class="modal-label">{{ $t('settings.ai.providerName') }} <span class="required">*</span></label>
          <input
            v-model="providerForm.name"
            type="text"
            class="setting-input"
            :placeholder="$t('settings.ai.providerNamePlaceholder')"
          >
        </div>

        <div class="modal-field">
          <label class="modal-label">{{ $t('settings.ai.providerBaseUrl') }} <span class="required">*</span></label>
          <input
            v-model="providerForm.baseUrl"
            type="text"
            class="setting-input"
            placeholder="https://api.example.com/v1"
          >
        </div>

        <div class="modal-field">
          <label class="modal-label">{{ $t('settings.ai.providerApiKey') }}</label>
          <input
            v-model="providerForm.apiKey"
            type="password"
            class="setting-input"
            :placeholder="$t('settings.ai.apiKeyPlaceholder')"
          >
        </div>

        <div class="modal-field">
          <label class="modal-label">{{ $t('settings.ai.providerDefaultModel') }}</label>
          <input
            v-model="providerForm.defaultModel"
            type="text"
            class="setting-input"
            :placeholder="$t('settings.ai.modelPlaceholder')"
          >
        </div>

        <div class="modal-field">
          <label class="modal-label">{{ $t('settings.ai.providerModels') }}</label>
          <textarea
            v-model="providerForm.modelsText"
            class="setting-textarea"
            rows="3"
            :placeholder="$t('settings.ai.providerModelsPlaceholder')"
          />
        </div>
      </div>

      <div class="custom-modal-footer">
        <button class="btn-secondary btn-sm" @click="showCustomModal = false">
          {{ $t('common.cancel') }}
        </button>
        <button
          class="btn-primary btn-sm"
          :disabled="!providerForm.name.trim() || !providerForm.baseUrl.trim()"
          @click="saveCustomProviderForm"
        >
          {{ $t('common.save') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './settings-section-shared.css';
/* ─── AI 配置 ─── */
.setting-input {
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-size: 13px;
  min-width: 180px;
  outline: none;
  transition: border-color 0.15s;
}
.setting-input:focus {
  border-color: var(--color-accent);
}
.setting-input:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.setting-input-narrow {
  min-width: 100px;
  max-width: 120px;
}
.temp-control {
  display: flex;
  align-items: center;
  gap: 8px;
}
.temp-slider {
  width: 120px;
  accent-color: var(--color-accent);
}
.temp-value {
  font-size: 13px;
  font-family: var(--font-mono);
  color: var(--color-text-secondary);
  min-width: 28px;
  text-align: center;
}

/* ─── AI 服务商与模型管理增强 ─── */
.ai-provider-action-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.custom-provider-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}

.custom-providers-container {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
  margin-bottom: 8px;
  padding: 8px 10px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
}

.custom-provider-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border-light);
  transition: all 0.15s;
}

.custom-provider-item.active {
  border-color: var(--color-accent);
  background: color-mix(in srgb, var(--color-accent) 6%, var(--color-bg-primary));
}

.cp-left {
  flex: 1;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cp-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cp-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.cp-badge-active {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 10px;
  background: var(--color-accent);
  color: #fff;
  font-weight: 500;
}

.cp-url {
  font-size: 11px;
  color: var(--color-text-tertiary);
  font-family: monospace;
}

.cp-meta {
  font-size: 11px;
  color: var(--color-text-secondary);
}

.cp-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn-ghost {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: all 0.12s;
}

.icon-btn-ghost:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.icon-btn-ghost.danger:hover {
  background: color-mix(in srgb, var(--color-error) 12%, transparent);
  color: var(--color-error);
}

/* API Key 输入框容器（带明文查看切换按钮） */
.api-key-input-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1;
  max-width: 380px;
}

.api-key-input {
  width: 100%;
  padding-right: 32px !important;
}

.api-key-toggle-btn {
  position: absolute;
  right: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--color-text-tertiary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.15s ease;
}

.api-key-toggle-btn:hover {
  color: var(--color-text-primary);
}

/* 官方端点轻量提示 */
.official-endpoint-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  font-size: 11.5px;
  color: var(--color-text-tertiary);
  background: color-mix(in srgb, var(--color-bg-secondary) 80%, transparent);
  border-radius: var(--radius-sm);
  margin-top: -4px;
}

.official-endpoint-hint code {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  color: var(--color-accent);
}

.official-endpoint-hint .hint-icon {
  color: var(--color-success);
  flex-shrink: 0;
}

/* 模型手写与快捷标签 */
.model-setting-row {
  align-items: flex-start !important;
}

.model-input-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  max-width: 380px;
}

.model-input-text {
  flex: 1;
  min-width: 0;
}

.fetch-icon-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

/* 通用轻量图标按钮 */
.icon-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.icon-btn-secondary:hover:not(:disabled) {
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  border-color: var(--color-text-tertiary);
}

.icon-btn-secondary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.fetch-model-feedback {
  font-size: 11px;
  color: var(--color-accent);
  margin-top: -4px;
  padding-left: 28px;
}

.spin-anim {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

/* 自定义服务商弹窗 */
.custom-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.custom-modal-card {
  width: 100%;
  max-width: 460px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: modal-enter 0.18s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes modal-enter {
  from {
    transform: scale(0.96);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}

.custom-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--color-border-light);
}

.custom-modal-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0;
}

.custom-modal-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 65vh;
  overflow-y: auto;
}

.modal-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.modal-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-secondary);
}

.modal-label .required {
  color: var(--color-error);
}

.setting-textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: 12px;
  line-height: 1.5;
  outline: none;
  resize: vertical;
  font-family: inherit;
  box-sizing: border-box;
}

.setting-textarea:focus {
  border-color: var(--color-accent);
}

.custom-modal-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--color-border-light);
  background: var(--color-bg-secondary);
}
</style>
