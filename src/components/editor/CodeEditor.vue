<!-- @author ixxxxoooo -->
<!-- CodeMirror 6 封装组件 — 高性能代码编辑器，支持语法高亮、深浅主题 -->
<script setup lang="ts">
import type { Extension } from '@codemirror/state';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, foldGutter, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { placeholder as cmPlaceholder, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';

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
let view: EditorView | null = null;
let isUpdatingFromProp = false;
/** 编辑器重建序号，用于忽略过期的异步语言包加载 */
let editorGeneration = 0;

type SqlLangModule = typeof import('@codemirror/lang-sql');

/**
 * 解析 CodeMirror SQL 方言对象
 * @param mod SQL 语言包模块
 * @param key 方言键
 */
function resolveSqlDialect(mod: SqlLangModule, key: string) {
  const map: Record<string, SqlLangModule['StandardSQL']> = {
    mysql: mod.MySQL,
    mariadb: mod.MariaSQL,
    postgresql: mod.PostgreSQL,
    postgres: mod.PostgreSQL,
    sqlite: mod.SQLite,
    mssql: mod.MSSQL,
    standard: mod.StandardSQL,
  };
  return map[key] ?? mod.StandardSQL;
}

/**
 * 根据语言类型动态加载对应的 CodeMirror 语言扩展
 * @param lang 语言标识
 * @returns 语言扩展或空数组
 */
async function getLanguageExtension(lang: string): Promise<Extension[]> {
  switch (lang) {
    case 'javascript':
    case 'typescript':
      return [(await import('@codemirror/lang-javascript')).javascript()];
    case 'json':
      return [(await import('@codemirror/lang-json')).json()];
    case 'html':
      return [(await import('@codemirror/lang-html')).html()];
    case 'css':
      return [(await import('@codemirror/lang-css')).css()];
    case 'xml':
      return [(await import('@codemirror/lang-xml')).xml()];
    case 'markdown':
      return [(await import('@codemirror/lang-markdown')).markdown()];
    case 'python':
      return [(await import('@codemirror/lang-python')).python()];
    case 'java':
      return [(await import('@codemirror/lang-java')).java()];
    case 'sql': {
      const mod = await import('@codemirror/lang-sql');
      return [mod.sql({ dialect: resolveSqlDialect(mod, props.sqlDialect) })];
    }
    case 'rust':
      return [(await import('@codemirror/lang-rust')).rust()];
    case 'cpp':
    case 'c':
      return [(await import('@codemirror/lang-cpp')).cpp()];
    case 'mermaid': {
      // 轻量 StreamLanguage：高亮 Mermaid 关键字与注释
      // 注意：必须用 stream.match 消费字符；eslint prefer-regex-test 在此场景不适用
      const { StreamLanguage } = await import('@codemirror/language');
      const keywords
        = /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram-v2|stateDiagram|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|C4Context|C4Container|C4Component|C4Dynamic|C4Deployment|mindmap|timeline|sankey-beta|sankey|block-beta|block|radar-beta|radar|participant|actor|Note|loop|alt|opt|par|and|else|end|section|title|dateFormat|axis|curve|columns)\b/;
      return [
        StreamLanguage.define({
          startState: () => ({}),
          token(stream) {
            if (stream.eatSpace())
              return null;
            /* eslint-disable e18e/prefer-regex-test -- StringStream 需 match 才能前进 */
            if (stream.match(/^%%.*/))
              return 'comment';
            if (stream.match(/^".*?"/) || stream.match(/^'.*?'/))
              return 'string';
            if (stream.match(keywords))
              return 'keyword';
            if (stream.match(/^[A-Z_][\w-]*/i))
              return 'variableName';
            if (stream.match(/^[{}[\]()]/))
              return 'bracket';
            if (stream.match(/^(?:-->|->|==>|--|\|)/) || stream.match(/^=+/))
              return 'operator';
            /* eslint-enable e18e/prefer-regex-test */
            stream.next();
            return null;
          },
        }),
      ];
    }
    default:
      return [];
  }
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
 * @param langExtensions 动态加载的语言扩展
 * @returns 扩展数组
 */
function buildExtensions(langExtensions: Extension[]) {
  const extensions: Extension[] = [
    history(),
    bracketMatching(),
    closeBrackets(),
    highlightSelectionMatches(),
    foldGutter(),
    keymap.of([...defaultKeymap, ...historyKeymap, ...closeBracketsKeymap, ...searchKeymap]),
    EditorView.updateListener.of((update) => {
      if (update.docChanged && !isUpdatingFromProp) {
        const value = update.state.doc.toString();
        emit('update:modelValue', value);
        emit('change', value);
      }
    }),
    ...langExtensions,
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
 * 创建编辑器实例（语言包按需动态加载）
 */
async function createEditor() {
  if (!containerRef.value)
    return;

  const generation = ++editorGeneration;
  const langExtensions = await getLanguageExtension(props.language);
  if (generation !== editorGeneration || !containerRef.value)
    return;

  if (view) {
    view.destroy();
    view = null;
  }

  view = new EditorView({
    state: EditorState.create({
      doc: props.modelValue,
      extensions: buildExtensions(langExtensions),
    }),
    parent: containerRef.value,
  });
}

/** 外部 modelValue 变化时同步到编辑器 */
watch(
  () => props.modelValue,
  (newVal) => {
    if (!view)
      return;
    const current = view.state.doc.toString();
    if (current !== newVal) {
      isUpdatingFromProp = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: newVal },
      });
      isUpdatingFromProp = false;
    }
  },
);

/** 语言、SQL 方言、主题、只读变化时重建编辑器 */
watch([() => props.language, () => props.sqlDialect, () => props.dark, () => props.readonly], async () => {
  const currentDoc = view?.state.doc.toString() ?? props.modelValue;
  await createEditor();
  if (view && currentDoc !== props.modelValue) {
    isUpdatingFromProp = true;
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: currentDoc },
    });
    isUpdatingFromProp = false;
  }
});

onMounted(() => {
  nextTick(() => void createEditor());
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
