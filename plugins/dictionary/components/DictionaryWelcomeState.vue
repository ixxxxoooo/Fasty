<!-- @author ixxxxoooo -->
<!-- 词典欢迎默认态 -->
<script setup lang="ts">
import { BookOpen, Languages, Sparkles, Volume2 } from 'lucide-vue-next';
</script>

<template>
  <div class="dict-welcome-state">
    <div class="welcome-icon-box">
      <BookOpen :size="48" />
    </div>
    <h2 class="welcome-title">
      {{ $t('dictionary.title') }}
    </h2>
    <p class="welcome-desc">
      {{ $t('dictionary.searchPlaceholder') }}
    </p>
    <div class="welcome-features-grid">
      <div class="feature-item">
        <Sparkles :size="14" class="text-success" />
        <span>{{ $t('dictionary.featureFuzzy') }}</span>
      </div>
      <div class="feature-item">
        <Languages :size="14" class="text-purple" />
        <span>{{ $t('dictionary.featureReverse') }}</span>
      </div>
      <div class="feature-item">
        <Volume2 :size="14" class="text-accent" />
        <span>{{ $t('dictionary.featurePronunciation') }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import './dictionaryShared.css';

.dict-welcome-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex: 1;
  padding: 30px 20px;
  text-align: center;
}

.welcome-icon-box {
  color: var(--color-text-tertiary);
  opacity: 0.6;
  margin-bottom: 12px;
}

.welcome-title {
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0 0 6px;
}

.welcome-desc {
  font-size: var(--text-base);
  color: var(--color-text-tertiary);
  margin: 0 0 20px;
}

.welcome-features-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: color-mix(in srgb, var(--color-text-primary) 2%, transparent);
  padding: 14px 20px;
  border-radius: 10px;
  border: 0.5px solid var(--color-separator);
}

.feature-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
}
</style>
