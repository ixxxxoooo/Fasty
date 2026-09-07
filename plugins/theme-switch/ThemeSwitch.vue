<!-- @author ixxxxoooo -->
<!-- 主题切换兜底：正常走 mainHide；误入时执行切换并返回 -->
<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { hideWindow } from '@/services/tauri';
import { logger } from '@/utils/logger';

const router = useRouter();

onMounted(async () => {
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('execute_main_hide_command', {
      pluginId: 'theme-switch',
      commandName: 'toggle',
    });
  }
  catch (e) {
    logger.error('theme-switch', '切换失败', e);
  }
  try {
    await hideWindow();
  }
  catch (e) {
    logger.warn('theme-switch', '隐藏窗口失败', e);
  }
  router.replace('/');
});
</script>

<template>
  <div class="theme-fallback">
    {{ $t('themeSwitch.switching') }}
  </div>
</template>

<style scoped>
.theme-fallback {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  color: var(--color-text-secondary);
}
</style>
