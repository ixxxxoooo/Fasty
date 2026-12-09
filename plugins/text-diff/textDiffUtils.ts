// @author ixxxxoooo
// 文本对比插件 — CodeMirror 语言扩展映射

import { cpp } from '@codemirror/lang-cpp';
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { java } from '@codemirror/lang-java';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { sql } from '@codemirror/lang-sql';
import { xml } from '@codemirror/lang-xml';

/**
 * 获取 CodeMirror 语言扩展
 * @param lang 语言标识
 * @returns 扩展数组
 */
export function getLanguageExtension(lang: string) {
  const map: Record<string, () => ReturnType<typeof json>> = {
    json,
    javascript,
    html,
    css,
    xml,
    markdown,
    python,
    java,
    sql,
    rust,
    cpp,
  };
  return map[lang] ? [map[lang]()] : [];
}
