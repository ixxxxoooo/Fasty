<!-- @author ixxxxoooo -->
<!-- 加载中与错误重试视图 -->
<script setup lang="ts">
import { Loader2, RotateCw } from 'lucide-vue-next';
import { useI18n } from 'vue-i18n';

defineProps<{
  mode: 'loading' | 'error'
  errorMsg?: string | null
}>();

const emit = defineEmits<{
  retry: []
}>();

const { t } = useI18n();
</script>

<template>
  <div v-if="mode === 'loading'" class="weather-loading-view">
    <Loader2 :size="28" class="animate-spin loading-spinner" />
    <span class="loading-text">{{ t('weather.loading') }}</span>
  </div>

  <div v-else class="weather-error-view">
    <p class="error-msg">
      {{ errorMsg }}
    </p>
    <button class="retry-btn" @click="emit('retry')">
      <RotateCw :size="13" />
      <span>{{ t('weather.retry') }}</span>
    </button>
  </div>
</template>

<style scoped>
.weather-loading-view,
.weather-error-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}
.loading-spinner {
  color: var(--color-accent);
}
.loading-text {
  font-size: var(--text-base);
  color: var(--color-text-secondary);
}
.error-msg {
  font-size: var(--text-base);
  color: var(--color-error);
}
.retry-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: var(--radius-md, 8px);
  border: 0.5px solid var(--color-separator);
  background: var(--color-bg-secondary);
  color: var(--color-text-primary);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: all var(--duration-normal) ease;
}
.retry-btn:hover {
  background: var(--color-bg-tertiary);
}
</style>
