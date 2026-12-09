<!-- @author ixxxxoooo -->
<!-- 翻译助手 AI 未配置引导弹窗 -->
<script setup lang="ts">
import { Bot, Settings as SettingsIcon } from 'lucide-vue-next';

defineProps<{
  visible: boolean
}>();

const emit = defineEmits<{
  close: []
  goToSettings: []
}>();
</script>

<template>
  <Transition name="fade">
    <div v-if="visible" class="modal-backdrop" @click="emit('close')">
      <div class="modal-dialog" @click.stop>
        <div class="modal-icon-wrap">
          <Bot :size="24" />
        </div>
        <h4 class="modal-title">
          {{ $t('translator.aiConfigTitle') }}
        </h4>
        <p class="modal-desc">
          {{ $t('translator.aiConfigDesc') }}
        </p>
        <div class="modal-actions">
          <button class="modal-cancel-btn" @click="emit('close')">
            {{ $t('common.cancel') }}
          </button>
          <button class="modal-primary-btn" @click="emit('goToSettings')">
            <SettingsIcon :size="13" />
            <span>{{ $t('translator.goToSettings') }}</span>
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.modal-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 50;
}

.modal-dialog {
  width: 280px;
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  padding: 18px;
  text-align: center;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.2);
}

.modal-icon-wrap {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: rgba(139, 92, 246, 0.12);
  color: #8b5cf6;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 10px;
}

.modal-title {
  margin: 0 0 6px;
  font-size: var(--text-md);
  font-weight: 600;
}

.modal-desc {
  margin: 0 0 14px;
  font-size: var(--text-sm);
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.modal-actions {
  display: flex;
  gap: 8px;
}

.modal-cancel-btn {
  flex: 1;
  padding: 6px 12px;
  font-size: var(--text-sm);
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.modal-primary-btn {
  flex: 1;
  padding: 6px 12px;
  font-size: var(--text-sm);
  border: none;
  background: var(--color-accent);
  color: var(--color-on-accent);
  border-radius: var(--radius-md);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--duration-slow) ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
