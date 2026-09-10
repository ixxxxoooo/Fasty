<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import { logger } from '@/utils/logger';

const failed = ref(false);
const generation = ref(0);
onErrorCaptured((error) => {
  logger.error('plugin', '插件运行失败', error);
  failed.value = true;
  return false;
});
function retry(): void {
  generation.value++;
  failed.value = false;
}
</script>

<template>
  <div v-if="failed" class="plugin-error" role="alert">
    <p>{{ $t('pluginView.loadFailed') }}</p>
    <button @click="retry">
      {{ $t('common.retry') }}
    </button>
  </div>
  <div v-else :key="generation" class="plugin-boundary">
    <slot />
  </div>
</template>

<style scoped>
.plugin-boundary {
  display: contents;
}
.plugin-error {
  padding: 24px;
  color: var(--color-text-secondary);
}
button {
  color: var(--color-accent);
  cursor: pointer;
}
</style>
