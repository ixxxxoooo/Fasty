// @author ixxxxoooo
import type { SqlDialectId } from './sqlDialectUtils';
import { format } from 'sql-formatter';
import { toFormatterLanguage } from './sqlDialectUtils';

export * from './sqlDialectUtils';

/**
 * 格式化 SQL
 * @param sql 原始 SQL
 * @param dialect 方言
 * @param tabWidth 缩进空格数
 */
export function formatSql(sql: string, dialect: SqlDialectId = 'mysql', tabWidth = 2): string {
  const trimmed = sql.trim();
  if (!trimmed)
    return '';

  return format(trimmed, {
    language: toFormatterLanguage(dialect),
    tabWidth: Math.min(8, Math.max(1, tabWidth)),
    keywordCase: 'upper',
    dataTypeCase: 'upper',
    functionCase: 'upper',
    logicalOperatorNewline: 'before',
    expressionWidth: 80,
    linesBetweenQueries: 1,
  });
}

/**
 * 在保留字符串字面量的前提下压缩空白
 * @param sql SQL 文本
 */
export function collapseSqlWhitespace(sql: string): string {
  let result = '';
  let i = 0;
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];

    // 注释必须先于空白处理，行注释的终止换行具有语义。
    if (sql.startsWith('--', i) || ch === '#') {
      const end = sql.indexOf('\n', i);
      if (end < 0) {
        result += sql.slice(i);
        break;
      }
      result += `${sql.slice(i, end)}\n`;
      i = end + 1;
      continue;
    }
    if (sql.startsWith('/*', i)) {
      const end = sql.indexOf('*/', i + 2);
      const next = end < 0 ? n : end + 2;
      result += sql.slice(i, next);
      i = next;
      continue;
    }

    // 单引号 / 双引号字符串
    if (ch === '\'' || ch === '"') {
      const quote = ch;
      result += quote;
      i += 1;
      while (i < n) {
        const c = sql[i];
        result += c;
        i += 1;
        // SQL 转义：'' 或 ""
        if (c === quote) {
          if (i < n && sql[i] === quote) {
            result += quote;
            i += 1;
            continue;
          }
          break;
        }
        // 反斜杠转义（部分方言）
        if (c === '\\' && i < n) {
          result += sql[i];
          i += 1;
        }
      }
      continue;
    }

    // 反引号标识符
    if (ch === '`') {
      result += '`';
      i += 1;
      while (i < n) {
        const c = sql[i];
        result += c;
        i += 1;
        if (c === '`') {
          if (i < n && sql[i] === '`') {
            result += '`';
            i += 1;
            continue;
          }
          break;
        }
      }
      continue;
    }

    // 空白折叠为一个空格
    if (/\s/.test(ch)) {
      if (result.length > 0 && result[result.length - 1] !== ' ') {
        result += ' ';
      }
      i += 1;
      while (i < n && /\s/.test(sql[i])) i += 1;
      continue;
    }

    result += ch;
    i += 1;
  }

  return result.trim();
}

/**
 * 压缩 SQL（先规范化再折叠空白）
 * @param sql 原始 SQL
 * @param dialect 方言
 */
export function minifySql(sql: string, dialect: SqlDialectId = 'mysql'): string {
  const trimmed = sql.trim();
  if (!trimmed)
    return '';

  // 先用格式化器规范化语法边界，再折叠空白
  const normalized = format(trimmed, {
    language: toFormatterLanguage(dialect),
    tabWidth: 1,
    keywordCase: 'upper',
    denseOperators: true,
    linesBetweenQueries: 0,
  });
  return collapseSqlWhitespace(normalized);
}
