<!-- @author ixxxxoooo -->
<!-- 翻译助手快速目标语言胶囊条 -->
<script setup lang="ts">
defineProps<{
  targetLang: string
  quickLangs: Array<{ code: string, label: string }>
}>();

const emit = defineEmits<{
  'update:targetLang': [value: string]
}>();
</script>

<template>
  <div class="quick-lang-strip">
    <span class="strip-label">{{ $t('translator.targetLang') }}:</span>
    <div class="strip-capsules">
      <button
        v-for="ql in quickLangs"
        :key="ql.code"
        class="strip-capsule"
        :class="[{ active: targetLang === ql.code }]"
        @click="emit('update:targetLang', ql.code)"
      >
        {{ ql.label }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.quick-lang-strip {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-xs);
  flex-shrink: 0;
}

.strip-label {
  color: var(--color-text-tertiary);
}

.strip-capsules {
  display: flex;
  align-items: center;
  gap: 4px;
}

.strip-capsule {
  padding: 2px 7px;
  font-size: var(--text-2xs);
  border: 1px solid var(--color-border);
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  border-radius: 10px;
  cursor: pointer;
  transition: all var(--duration-normal);
}

.strip-capsule.active {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--color-on-accent);
}

.strip-capsule:hover:not(.active) {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
</style>
