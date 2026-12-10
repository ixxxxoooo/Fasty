<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { RefreshCw } from 'lucide-vue-next';
import { computed } from 'vue';
import { useAppUpdate } from '@/composables/useAppUpdate';
import { useSettingsStore } from '@/stores/settings';
import { logger } from '@/utils/logger';
import { describeUpdate, splitNotes } from './updateStatusUtils';

const settingsStore = useSettingsStore();
const { state, check, download, apply } = useAppUpdate();

const view = computed(() => describeUpdate(state.value));
const notes = computed(() =>
  state.value.phase === 'found' || state.value.phase === 'ready' ? splitNotes(state.value.notes) : [],
);
/** 主按钮在检查中 / 下载中处于禁用 */
const disabled = computed(() => view.value.action === 'none');

/** 执行主按钮对应的动作 */
async function onPrimary(): Promise<void> {
  if (view.value.action === 'check')
    await check();
  else if (view.value.action === 'download')
    await download();
  else if (view.value.action === 'apply')
    await apply();
}

/** 切换「自动下载更新」 */
async function toggleAuto(event: Event): Promise<void> {
  const checked = (event.target as HTMLInputElement).checked;
  try {
    await settingsStore.updateSetting('auto_update', String(checked));
  }
  catch (e: unknown) {
    logger.error('settings', '更新自动下载偏好失败', e);
  }
}
</script>

<template>
  <div class="setting-group">
    <div class="setting-row">
      <div class="setting-info">
        <RefreshCw :size="16" class="setting-row-icon" />
        <div>
          <span class="setting-label">{{ $t('settings.about.checkUpdate') }}</span>
          <span class="setting-desc" :class="{ 'update-error': view.isError }" data-selectable>
            {{ $t(view.messageKey, view.params) }}
          </span>
          <span v-if="view.isError && state.error" class="setting-desc update-error" data-selectable>{{
            state.error
          }}</span>
        </div>
      </div>
      <button class="btn-secondary btn-sm" :disabled="disabled" @click="onPrimary">
        {{ $t(view.buttonKey) }}
      </button>
    </div>

    <ul v-if="notes.length" class="update-notes" data-selectable>
      <li v-for="note in notes" :key="note">
        {{ note }}
      </li>
    </ul>

    <div class="setting-row">
      <div class="setting-info">
        <div>
          <span class="setting-label">{{ $t('settings.about.autoUpdate') }}</span>
          <span class="setting-desc">{{ $t('settings.about.autoUpdateDesc') }}</span>
        </div>
      </div>
      <label class="toggle">
        <input type="checkbox" :checked="settingsStore.autoUpdate" @change="toggleAuto">
        <span class="toggle-slider" />
      </label>
    </div>
  </div>
</template>

<style scoped>
@import './settings-section-shared.css';

.update-error {
  color: var(--color-error);
}
.update-notes {
  margin: 0;
  padding: var(--space-4) 0 var(--space-4) var(--space-8);
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  list-style: disc;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-light) 50%, transparent);
}
</style>
