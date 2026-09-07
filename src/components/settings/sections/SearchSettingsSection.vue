<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { Eye, Search } from 'lucide-vue-next';
import { useSettingsStore } from '@/stores/settings';

const settingsStore = useSettingsStore();
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Search :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.search.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.search.desc') }}
        </p>
      </div>
    </div>

    <div class="setting-group">
      <div class="setting-row">
        <div class="setting-info">
          <Eye :size="16" class="setting-row-icon" />
          <div>
            <span class="setting-label">{{ $t('settings.search.fileSearch') }}</span>
            <span class="setting-desc">{{ $t('settings.search.fileSearchDesc') }}</span>
          </div>
        </div>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settingsStore.fileSearchEnabled"
            @change="
              settingsStore.updateSetting(
                'file_search_enabled',
                ($event.target as HTMLInputElement).checked ? 'true' : 'false',
              )
            "
          >
          <span class="toggle-slider" />
        </label>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
</style>
