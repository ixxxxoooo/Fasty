/**
 * SQL 格式化工具 — 方言映射、格式化、压缩
 * @author ixxxxoooo
 */
import { format } from 'sql-formatter';

/** 插件支持的 SQL 方言 ID */
export type SqlDialectId =
  | 'mysql'
  | 'tidb'
  | 'starrocks'
  | 'spark'
  | 'presto'
  | 'trino'
  | 'hive'
  | 'postgresql'
  | 'mariadb'
  | 'sql';

/** sql-formatter 实际 language 参数 */
export type SqlFormatterLanguage =
  | 'mysql'
  | 'tidb'
  | 'spark'
  | 'trino'
  | 'hive'
  | 'postgresql'
  | 'mariadb'
  | 'sql';

/** CodeMirror @codemirror/lang-sql 方言键 */
export type CodeMirrorSqlDialectKey =
  | 'mysql'
  | 'mariadb'
  | 'postgresql'
  | 'sqlite'
  | 'mssql'
  | 'standard';

/** 方言选项（供 UI 下拉） */
export interface SqlDialectOption {
  id: SqlDialectId;
  /** i18n 键后缀，如 dialects.mysql */
  labelKey: string;
}

/** 全部可选方言（展示顺序） */
export const SQL_DIALECT_OPTIONS: SqlDialectOption[] = [
  { id: 'mysql', labelKey: 'mysql' },
  { id: 'tidb', labelKey: 'tidb' },
  { id: 'starrocks', labelKey: 'starrocks' },
  { id: 'spark', labelKey: 'spark' },
  { id: 'presto', labelKey: 'presto' },
  { id: 'trino', labelKey: 'trino' },
  { id: 'hive', labelKey: 'hive' },
  { id: 'postgresql', labelKey: 'postgresql' },
  { id: 'mariadb', labelKey: 'mariadb' },
  { id: 'sql', labelKey: 'sql' },
];

/**
 * 将插件方言映射为 sql-formatter language
 * StarRocks ≈ MySQL；Presto ≈ Trino
 * @param dialect 插件方言
 */
export function toFormatterLanguage(dialect: SqlDialectId): SqlFormatterLanguage {
  switch (dialect) {
    case 'starrocks':
      return 'mysql';
    case 'presto':
      return 'trino';
    case 'mysql':
    case 'tidb':
    case 'spark':
    case 'trino':
    case 'hive':
    case 'postgresql':
    case 'mariadb':
    case 'sql':
      return dialect;
    default:
      return 'sql';
  }
}

/**
 * 将插件方言映射为 CodeMirror SQL 高亮方言
 * @param dialect 插件方言
 */
export function toCodeMirrorDialect(dialect: SqlDialectId): CodeMirrorSqlDialectKey {
  switch (dialect) {
    case 'mysql':
    case 'tidb':
    case 'starrocks':
    case 'mariadb':
    case 'hive':
    case 'spark':
      return 'mysql';
    case 'postgresql':
      return 'postgresql';
    case 'presto':
    case 'trino':
    case 'sql':
    default:
      return 'standard';
  }
}

/**
 * 格式化 SQL
 * @param sql 原始 SQL
 * @param dialect 方言
 * @param tabWidth 缩进空格数
 */
export function formatSql(
  sql: string,
  dialect: SqlDialectId = 'mysql',
  tabWidth = 2,
): string {
  const trimmed = sql.trim();
  if (!trimmed) return '';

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

    // 单引号 / 双引号字符串
    if (ch === "'" || ch === '"') {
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
  if (!trimmed) return '';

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

/**
 * 校验方言 ID 是否合法，非法时回退 mysql
 * @param value 任意输入
 */
export function normalizeDialect(value: unknown): SqlDialectId {
  if (typeof value === 'string' && SQL_DIALECT_OPTIONS.some((d) => d.id === value)) {
    return value as SqlDialectId;
  }
  return 'mysql';
}
