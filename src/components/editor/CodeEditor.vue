<!-- @author ixxxxoooo -->
<!-- CodeMirror 6 封装组件 — 高性能代码编辑器，支持语法高亮、深浅主题 -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch, nextTick } from 'vue';
import { EditorView, keymap, placeholder as cmPlaceholder, lineNumbers } from '@codemirror/view';
import { EditorState } from '@codemirror/state';
import { json } from '@codemirror/lang-json';
import { javascript } from '@codemirror/lang-javascript';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { xml } from '@codemirror/lang-xml';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { sql, MySQL, MariaSQL, PostgreSQL, SQLite, MSSQL, StandardSQL } from '@codemirror/lang-sql';
import { rust } from '@codemirror/lang-rust';
import { cpp } from '@codemirror/lang-cpp';
import { oneDark } from '@codemirror/theme-one-dark';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { syntaxHighlighting, defaultHighlightStyle, foldGutter, bracketMatching } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';

const props = withDefaults(defineProps<{
  /** 编辑器内容（v-model） */
  modelValue: string;
  /** 语言类型 */
  language?: string;
  /**
   * SQL 方言（仅 language=sql 时生效）
   * mysql | mariadb | postgresql | sqlite | mssql | standard
   */
  sqlDialect?: string;
  /** 占位提示文本 */
  placeholder?: string;
  /** 是否只读 */
  readonly?: boolean;
  /** 是否显示行号 */
  showLineNumbers?: boolean;
  /** 是否深色主题 */
  dark?: boolean;
  /** 最小高度 */
  minHeight?: string;
}>(), {
  language: 'json',
  sqlDialect: 'standard',
  placeholder: '',
  readonly: false,
  showLineNumbers: true,
  dark: false,
  minHeight: '100px',
});

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'change', value: string): void;
}>();

const containerRef = ref<HTMLDivElement>();
let view: EditorView | null = null;
let isUpdatingFromProp = false;

/**
 * 解析 CodeMirror SQL 方言对象
 * @param key 方言键
 */
function resolveSqlDialect(key: string) {
  const map: Record<string, typeof StandardSQL> = {
    mysql: MySQL,
    mariadb: MariaSQL,
    postgresql: PostgreSQL,
    postgres: PostgreSQL,
    sqlite: SQLite,
    mssql: MSSQL,
    standard: StandardSQL,
  };
  return map[key] ?? StandardSQL;
}

/**
 * 根据语言类型获取对应的 CodeMirror 语言扩展
 * @param lang 语言标识
 * @returns 语言扩展或空数组
 */
function getLanguageExtension(lang: string) {
  if (lang === 'sql') {
    return [sql({ dialect: resolveSqlDialect(props.sqlDialect) })];
  }
  const map: Record<string, () => ReturnType<typeof json>> = {
    json, javascript, typescript: javascript, html, css, xml,
    markdown, python, java, rust, cpp, c: cpp,
  };
  const factory = map[lang];
  return factory ? [factory()] : [];
}

/**
 * 创建 CodeMirror 主题扩展
 * @param isDark 是否深色
 * @returns 主题相关扩展数组
 */
function getThemeExtensions(isDark: boolean) {
  const extensions = [
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    EditorView.theme({
      '&': {
        height: '100%',
        fontSize: '13px',
        fontFamily: 'var(--font-mono)',
      },
      '.cm-content': {
        padding: '8px 0',
        caretColor: isDark ? '#fff' : '#000',
      },
      '.cm-gutters': {
        backgroundColor: isDark ? '#1c1c1e' : '#f5f5f7',
        color: isDark ? '#6e6e73' : '#86868b',
        border: 'none',
        borderRight: `1px solid ${isDark ? '#38383a' : '#e5e5ea'}`,
      },
      '.cm-activeLineGutter': {
        backgroundColor: isDark ? '#2c2c2e' : '#e8e8ed',
      },
      '.cm-activeLine': {
        backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
      },
      '.cm-selectionBackground': {
        backgroundColor: isDark ? 'rgba(10,132,255,0.3)' : 'rgba(0,122,255,0.2)',
      },
      '&.cm-focused .cm-selectionBackground': {
        backgroundColor: isDark ? 'rgba(10,132,255,0.4)' : 'rgba(0,122,255,0.25)',
      },
      '.cm-cursor': {
        borderLeftColor: isDark ? '#fff' : '#000',
      },
      '.cm-scroller': {
        overflow: 'auto',
      },
    }),
  ];
  if (isDark) {
    extensions.push(oneDark);
  }
  return extensions;
}

/**
 * 构建 CodeMirror 扩展数组
 * @returns 扩展数组
 */
function buildExtensions() {
  const extensions = [
    history(),
    bracketMatching(),
    closeBrackets(),
    highlightSelectionMatches(),
    foldGutter(),
    keymap.of([
      ...defaultKeymap,
      ...historyKeymap,
      ...closeBracketsKeymap,
      ...searchKeymap,
    ]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !isUpdatingFromProp) {
        const value = update.state.doc.toString();
        emit('update:modelValue', value);
        emit('change', value);
      }
    }),
    ...getLanguageExtension(props.language),
    ...getThemeExtensions(props.dark),
  ];

  if (props.showLineNumbers) {
    extensions.push(lineNumbers());
  }
  if (props.placeholder) {
    extensions.push(cmPlaceholder(props.placeholder));
  }
  if (props.readonly) {
    extensions.push(EditorState.readOnly.of(true));
  }

  return extensions;
}

/**
 * 创建编辑器实例
 */
function createEditor() {
  if (!containerRef.value) return;
  if (view) {
    view.destroy();
    view = null;
  }

  view = new EditorView({
    state: EditorState.create({
      doc: props.modelValue,
      extensions: buildExtensions(),
    }),
    parent: containerRef.value,
  });
}

/** 外部 modelValue 变化时同步到编辑器 */
watch(() => props.modelValue, (newVal) => {
  if (!view) return;
  const current = view.state.doc.toString();
  if (current !== newVal) {
    isUpdatingFromProp = true;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: newVal },
    });
    isUpdatingFromProp = false;
  }
});

/** 语言、SQL 方言、主题、只读变化时重建编辑器 */
watch(
  [() => props.language, () => props.sqlDialect, () => props.dark, () => props.readonly],
  () => {
  const currentDoc = view?.state.doc.toString() ?? props.modelValue;
  createEditor();
  if (view && currentDoc !== props.modelValue) {
    isUpdatingFromProp = true;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: currentDoc },
    });
    isUpdatingFromProp = false;
  }
});

onMounted(() => {
  nextTick(() => createEditor());
});

onUnmounted(() => {
  view?.destroy();
  view = null;
});

/**
 * 获取编辑器视图实例（供父组件使用）
 * @returns EditorView 或 null
 */
function getView(): EditorView | null {
  return view;
}

defineExpose({ getView });
</script>

<template>
  <div
    ref="containerRef"
    class="code-editor"
    :style="{ minHeight }"
  />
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
