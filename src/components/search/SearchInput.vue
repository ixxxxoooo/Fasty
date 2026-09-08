<!-- @author ixxxxoooo -->
<script setup lang="ts">
import { Search, X } from 'lucide-vue-next';
import { onMounted, ref } from 'vue';
import { cn } from '@/utils/cn';

export interface PastedImageData {
  dataUrl: string
  base64?: string
  width?: number
  height?: number
}

const props = withDefaults(defineProps<Props>(), {
  placeholder: '',
  autofocus: true,
  pastedImage: null,
});

const emit = defineEmits<{
  paste: [event: ClipboardEvent]
  clearImage: []
}>();

const model = defineModel<string>({ default: '' });

interface Props {
  placeholder?: string
  autofocus?: boolean
  pastedImage?: PastedImageData | null
}

const inputRef = ref<HTMLInputElement | null>(null);

/**
 * 监听按键：输入为空且按退格时快速清除已粘贴图片
 */
function handleKeyDown(event: KeyboardEvent) {
  if (event.key === 'Backspace' && !model.value && props.pastedImage) {
    event.preventDefault();
    emit('clearImage');
  }
}

/** 挂载后自动聚焦 */
onMounted(() => {
  if (props.autofocus) {
    inputRef.value?.focus();
  }
});

/** 暴露方法供父组件精准控焦与选中文本 */
defineExpose({
  focus: (options?: FocusOptions) => inputRef.value?.focus(options),
  select: () => inputRef.value?.select(),
  getInputElement: () => inputRef.value,
});
</script>

<template>
  <div class="search-input-wrapper" data-tauri-drag-region>
    <Search :size="20" class="search-icon" />

    <!-- 粘贴的图片胶囊标签 -->
    <div v-if="props.pastedImage" class="pasted-image-chip">
      <img :src="props.pastedImage.dataUrl" class="chip-thumb" alt="image">
      <span class="chip-label">{{ $t('launcher.pastedImageChip') }}</span>
      <button type="button" class="chip-remove-btn" :title="$t('launcher.clearImage')" @click.stop="emit('clearImage')">
        <X :size="12" />
      </button>
    </div>

    <input
      ref="inputRef"
      v-model="model"
      type="text"
      :placeholder="
        props.placeholder
          || (props.pastedImage ? $t('launcher.imageSearchPlaceholder') : $t('launcher.searchPlaceholder'))
      "
      :class="cn('search-input')"
      spellcheck="false"
      autocomplete="off"
      @keydown="handleKeyDown"
      @paste="emit('paste', $event)"
    >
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

.pasted-image-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 6px 2px 4px;
  background: var(--color-bg-secondary);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  flex-shrink: 0;
  user-select: none;
  animation: chip-fade-in 0.15s ease;
}

@keyframes chip-fade-in {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.chip-thumb {
  width: 22px;
  height: 22px;
  border-radius: 4px;
  object-fit: cover;
}

.chip-label {
  font-size: 12px;
  color: var(--color-text-secondary);
  font-weight: 500;
}

.chip-remove-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
  transition: all 0.1s ease;
}

.chip-remove-btn:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}

.search-input {
  flex: 1;
  border: none;
  outline: none;
  background: transparent;
  font-size: 20px;
  line-height: 1.25;
  font-weight: 380;
  color: var(--color-text-primary);
  font-family: var(--font-sans);
  user-select: text;
  min-width: 60px;
  caret-color: var(--color-caret);
}

.search-input::placeholder {
  color: var(--color-text-tertiary);
}
</style>
