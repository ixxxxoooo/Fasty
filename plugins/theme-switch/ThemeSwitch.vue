<!-- @author ixxxxoooo -->
<!-- 主题切换兜底：正常走 mainHide；误入时执行切换并返回 -->
<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';

const router = useRouter();

onMounted(async () => {
  try {
    await fasty.executeMainHide('toggle');
  }
  catch (e) {
    logger.error('theme-switch', '切换失败', e);
  }
  try {
    await fasty.hideMainWindow();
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
  font-size: var(--text-base);
  color: var(--color-text-secondary);
}
</style>
