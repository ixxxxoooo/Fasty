<!-- @author ixxxxoooo -->
<script setup lang="ts">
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
import AppSelect from '@/components/common/AppSelect.vue';
import { useAiSettings } from './useAiSettings';

const {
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
} = useAiSettings();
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
@import './AiSettingsSection.css';
</style>
