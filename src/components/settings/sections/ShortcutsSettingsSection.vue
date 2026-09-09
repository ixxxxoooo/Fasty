<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { AlertTriangle, Keyboard, Plus, X } from 'lucide-vue-next';
import ShortcutRecorder from '@/components/settings/ShortcutRecorder.vue';
import { useShortcutsSettings } from './useShortcutsSettings';

const {
  settingsStore,
  shortcutError,
  globalShortcuts,
  shortcutBindings,
  keywordSearchResults,
  focusedBindingId,
  allSearchableCommands,
  addBinding,
  removeBinding,
  saveBindingShortcut,
  onKeywordInput,
  onKeywordFocus,
  onKeywordBlur,
  selectMatch,
  getPluginIcon,
  handleSetLauncherShortcut,
} = useShortcutsSettings();
</script>

<template>
  <section class="settings-section">
    <div class="section-header compact-header">
      <Keyboard :size="18" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.shortcuts.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.shortcuts.desc') }}
        </p>
      </div>
    </div>

    <p v-if="shortcutError" class="shortcut-error">
      <AlertTriangle :size="14" style="vertical-align: middle; margin-right: 4px" />
      {{ shortcutError }}
    </p>

    <div class="setting-group">
      <h3 class="group-title">
        {{ $t('settings.shortcuts.system') }}
      </h3>
      <div class="hk-table">
        <div v-for="shortcut in globalShortcuts" :key="shortcut.action" class="hk-row">
          <span class="hk-name">{{ shortcut.action }}</span>
          <ShortcutRecorder
            v-if="shortcut.editable"
            compact
            :model-value="settingsStore.globalShortcut"
            @update:model-value="handleSetLauncherShortcut"
          />
          <kbd v-else class="hk-fixed">{{ shortcut.keys }}</kbd>
        </div>
      </div>
    </div>

    <div class="setting-group">
      <div class="group-title-row">
        <h3 class="group-title">
          {{ $t('settings.shortcuts.pluginBindings') }}
        </h3>
        <button class="add-binding-btn" :title="$t('settings.shortcuts.addBinding')" @click="addBinding">
          <Plus :size="13" /> {{ $t('settings.shortcuts.addBinding') }}
        </button>
      </div>
      <p class="group-desc">
        {{ $t('settings.shortcuts.bindingDesc') }}
      </p>

      <div v-if="shortcutBindings.length > 0" class="hk-table bindings-table">
        <div
          v-for="binding in shortcutBindings"
          :key="binding.id"
          class="hk-row binding"
          :class="{ 'dropdown-open': focusedBindingId === binding.id }"
        >
          <ShortcutRecorder
            compact
            :model-value="binding.shortcut"
            allow-clear
            :placeholder="$t('settings.shortcuts.record')"
            @update:model-value="(val: string) => saveBindingShortcut(binding, val)"
          />
          <div class="hk-keyword-wrap">
            <input
              v-model="binding.keyword"
              type="text"
              class="hk-keyword-input"
              :class="{ 'has-match': !!binding.pluginId }"
              :placeholder="binding.matchLabel || $t('settings.shortcuts.keywordPlaceholder')"
              @input="onKeywordInput(binding)"
              @focus="onKeywordFocus(binding)"
              @blur="onKeywordBlur(binding)"
            >
            <!-- 已绑定命令时显示标签 -->
            <span v-if="binding.matchLabel && !binding.keyword" class="binding-match-tag">{{
              binding.matchLabel
            }}</span>
            <!-- 有快捷键但未绑命令时显示提示（下拉展开时隐藏避免挤压） -->
            <span
              v-if="binding.shortcut && !binding.pluginId && focusedBindingId !== binding.id"
              class="binding-pending-hint"
            >
              <AlertTriangle :size="11" />
              {{ $t('settings.shortcuts.pendingCommand') }}
            </span>
            <!-- 下拉命令列表（聚焦或输入时显示） -->
            <div
              v-if="keywordSearchResults[binding.id]?.length && focusedBindingId === binding.id"
              class="keyword-dropdown"
            >
              <div
                v-for="match in keywordSearchResults[binding.id]"
                :key="`${match.pluginId}-${match.commandName}`"
                class="keyword-match"
                :class="{ active: binding.pluginId === match.pluginId && binding.commandName === match.commandName }"
                @mousedown.prevent="selectMatch(binding, match)"
              >
                <component
                  :is="
                    getPluginIcon(allSearchableCommands.find((c) => c.pluginId === match.pluginId)?.icon || 'puzzle')
                  "
                  :size="13"
                />
                <span class="match-plugin">{{ match.pluginName }}</span>
                <span class="match-arrow">→</span>
                <span class="match-title">{{ match.title }}</span>
              </div>
            </div>
          </div>
          <button class="binding-remove-btn" :title="$t('common.delete')" @click="removeBinding(binding)">
            <X :size="13" />
          </button>
        </div>
      </div>

      <p v-else class="empty-hint">
        {{ $t('settings.shortcuts.emptyHint') }}
      </p>

      <details v-if="allSearchableCommands.length > 0" class="command-reference">
        <summary class="reference-summary">
          {{ $t('settings.shortcuts.commandReference') }}
        </summary>
        <div class="reference-list">
          <div v-for="cmd in allSearchableCommands" :key="`${cmd.pluginId}-${cmd.commandName}`" class="reference-item">
            <component :is="getPluginIcon(cmd.icon)" :size="13" class="ref-icon" />
            <span class="ref-plugin">{{ cmd.pluginName }}</span>
            <span class="ref-arrow">→</span>
            <span class="ref-title">{{ cmd.title }}</span>
            <span v-if="cmd.keywords.length" class="ref-keywords">
              ({{ cmd.keywords.slice(0, 3).join(', ') }}<span v-if="cmd.keywords.length > 3"> …</span>)
            </span>
          </div>
        </div>
      </details>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
@import './ShortcutsSettingsSection.css';
</style>
