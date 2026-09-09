<!-- @author ixxxxoooo -->
<!-- CodeMirror 6 封装组件 — 高性能代码编辑器，支持语法高亮、深浅主题 -->
<script setup lang="ts">
import { ref } from 'vue';
import { useCodeEditor } from '@/composables/useCodeEditor';

const props = withDefaults(
  defineProps<{
    /** 编辑器内容（v-model） */
    modelValue: string
    /** 语言类型 */
    language?: string
    /**
     * SQL 方言（仅 language=sql 时生效）
     * mysql | mariadb | postgresql | sqlite | mssql | standard
     */
    sqlDialect?: string
    /** 占位提示文本 */
    placeholder?: string
    /** 是否只读 */
    readonly?: boolean
    /** 是否显示行号 */
    showLineNumbers?: boolean
    /** 是否深色主题 */
    dark?: boolean
    /** 最小高度 */
    minHeight?: string
  }>(),
  {
    language: 'json',
    sqlDialect: 'standard',
    placeholder: '',
    readonly: false,
    showLineNumbers: true,
    dark: false,
    minHeight: '100px',
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'change', value: string): void
}>();

const containerRef = ref<HTMLDivElement>();

const { getView } = useCodeEditor({
  props,
  containerRef,
  onUpdate: value => emit('update:modelValue', value),
  onChange: value => emit('change', value),
});

defineExpose({ getView });
</script>

<template>
  <div ref="containerRef" class="code-editor" :style="{ minHeight }" />
</template>

<style scoped>
.code-editor {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* 确保 CodeMirror 填满容器 */
.code-editor :deep(.cm-editor) {
  height: 100%;
}
</style>
