// @author ixxxxoooo
// CodeMirror 6 编辑器封装 — 语言包按需加载、主题与 v-model 同步

import type { Extension } from '@codemirror/state';
import type { Ref } from 'vue';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, foldGutter, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { placeholder as cmPlaceholder, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { nextTick, onMounted, onUnmounted, watch } from 'vue';

export interface CodeEditorProps {
  modelValue: string
  language?: string
  sqlDialect?: string
  placeholder?: string
  readonly?: boolean
  showLineNumbers?: boolean
  dark?: boolean
}

type SqlLangModule = typeof import('@codemirror/lang-sql');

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

async function getLanguageExtension(lang: string, sqlDialect: string): Promise<Extension[]> {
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
      return [mod.sql({ dialect: resolveSqlDialect(mod, sqlDialect) })];
    }
    case 'rust':
      return [(await import('@codemirror/lang-rust')).rust()];
    case 'cpp':
    case 'c':
      return [(await import('@codemirror/lang-cpp')).cpp()];
    case 'mermaid': {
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
        // Canvas 绘图需要，非主题色
        caretColor: isDark ? '#fff' : '#000',
      },
      '.cm-gutters': {
        // Canvas 绘图需要，非主题色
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

export interface UseCodeEditorOptions {
  props: CodeEditorProps
  containerRef: Ref<HTMLDivElement | undefined>
  onUpdate: (value: string) => void
  onChange: (value: string) => void
}

export function useCodeEditor(options: UseCodeEditorOptions) {
  let view: EditorView | null = null;
  let isUpdatingFromProp = false;
  let editorGeneration = 0;

  function buildExtensions(langExtensions: Extension[]) {
    const { props } = options;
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
          options.onUpdate(value);
          options.onChange(value);
        }
      }),
      ...langExtensions,
      ...getThemeExtensions(props.dark ?? false),
    ];

    if (props.showLineNumbers !== false) {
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

  async function createEditor() {
    if (!options.containerRef.value)
      return;

    const generation = ++editorGeneration;
    const langExtensions = await getLanguageExtension(
      options.props.language ?? 'json',
      options.props.sqlDialect ?? 'standard',
    );
    if (generation !== editorGeneration || !options.containerRef.value)
      return;

    if (view) {
      view.destroy();
      view = null;
    }

    view = new EditorView({
      state: EditorState.create({
        doc: options.props.modelValue,
        extensions: buildExtensions(langExtensions),
      }),
      parent: options.containerRef.value,
    });
  }

  watch(
    () => options.props.modelValue,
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

  watch(
    [
      () => options.props.language,
      () => options.props.sqlDialect,
      () => options.props.dark,
      () => options.props.readonly,
    ],
    async () => {
      const currentDoc = view?.state.doc.toString() ?? options.props.modelValue;
      await createEditor();
      if (view && currentDoc !== options.props.modelValue) {
        isUpdatingFromProp = true;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: currentDoc },
        });
        isUpdatingFromProp = false;
      }
    },
  );

  onMounted(() => {
    nextTick(() => void createEditor());
  });

  onUnmounted(() => {
    view?.destroy();
    view = null;
  });

  function getView(): EditorView | null {
    return view;
  }

  return { getView };
}
