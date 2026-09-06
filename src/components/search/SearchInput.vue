<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { Search } from 'lucide-vue-next';
import { cn } from '@/utils/cn';

const { t } = useI18n();
const model = defineModel<string>({ default: '' });

interface Props {
  placeholder?: string;
  autofocus?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: '',
  autofocus: true,
});

const inputRef = ref<HTMLInputElement | null>(null);

const emit = defineEmits<{
  paste: [event: ClipboardEvent];
}>();

/** 挂载后自动聚焦 */
onMounted(() => {
  if (props.autofocus) {
    inputRef.value?.focus();
  }
});

/** 暴露 focus 方法供父组件调用 */
defineExpose({
  focus: () => inputRef.value?.focus(),
});
</script>

<template>
  <div class="search-input-wrapper" data-tauri-drag-region>
    <Search :size="20" class="search-icon" />
    <input
      ref="inputRef"
      v-model="model"
      type="text"
      :placeholder="props.placeholder || $t('launcher.searchPlaceholder')"
      :class="cn('search-input')"
      spellcheck="false"
      autocomplete="off"
      @paste="emit('paste', $event)"
    />
  </div>
</template>

<style scoped>
.search-input-wrapper {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--color-border-light);
}

.search-icon {
  color: var(--color-text-tertiary);
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 20px;
  font-weight: 400;
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  user-select: text;
}

.search-input::placeholder {
  color: var(--color-text-tertiary);
}
</style>
