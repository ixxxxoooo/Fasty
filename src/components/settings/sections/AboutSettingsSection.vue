<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { Info } from 'lucide-vue-next';
import { useAppUpdate } from '@/composables/useAppUpdate';
import UpdateRow from './UpdateRow.vue';

/** 当前版本由后端状态提供，避免在前端写死 */
const { state } = useAppUpdate();
</script>

<template>
  <section class="settings-section">
    <div class="section-header">
      <Info :size="20" class="section-header-icon" />
      <div>
        <h2 class="section-title">
          {{ $t('settings.about.title') }}
        </h2>
        <p class="section-desc">
          {{ $t('settings.about.desc') }}
        </p>
      </div>
    </div>

    <div class="about-card">
      <img class="about-logo" src="/fasty-logo.png" alt="Fasty" draggable="false">
      <div class="about-info">
        <h3 class="about-name">
          Fasty
        </h3>
        <p class="about-version">
          {{ $t('common.version') }} {{ state.current_version }}
        </p>
        <p class="about-desc">
          {{ $t('settings.about.intro') }}
        </p>
      </div>
    </div>

    <UpdateRow />

    <div class="setting-group">
      <div class="about-row">
        <span class="detail-label">{{ $t('common.author') }}</span>
        <span class="detail-value">ixxxxoooo</span>
      </div>
      <div class="about-row">
        <span class="detail-label">{{ $t('settings.about.license') }}</span>
        <span class="detail-value">MIT</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
@import './settings-section-shared.css';
/* ─── 关于页 ─── */
.about-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  margin-bottom: 20px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  border: 0.5px solid var(--color-separator);
}
.about-logo {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-md);
  object-fit: contain;
  flex-shrink: 0;
}
.about-info {
  flex: 1;
}
.about-name {
  font-size: var(--text-xl);
  font-weight: 600;
}
.about-version {
  font-size: var(--text-base);
  color: var(--color-text-tertiary);
  margin-top: 2px;
}
.about-desc {
  font-size: var(--text-base);
  color: var(--color-text-secondary);
  margin-top: 6px;
}

.about-row {
  display: flex;
  justify-content: space-between;
  padding: 10px 0;
  border-bottom: 1px solid color-mix(in srgb, var(--color-border-light) 50%, transparent);
  font-size: var(--text-base);
}
.about-row:last-child {
  border-bottom: none;
}

.detail-label {
  font-size: var(--text-xs);
  color: var(--color-text-tertiary);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.detail-value {
  font-size: var(--text-base);
  color: var(--color-text-primary);
}
</style>
