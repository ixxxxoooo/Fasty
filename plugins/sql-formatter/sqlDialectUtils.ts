// @author ixxxxoooo
// 轻量方言元数据，不依赖格式化引擎。
/** 插件支持的 SQL 方言 ID */
export type SqlDialectId
  = 'mysql' | 'tidb' | 'starrocks' | 'spark' | 'presto' | 'trino' | 'hive' | 'postgresql' | 'mariadb' | 'sql';

/** sql-formatter 实际 language 参数 */
export type SqlFormatterLanguage = 'mysql' | 'tidb' | 'spark' | 'trino' | 'hive' | 'postgresql' | 'mariadb' | 'sql';

/** CodeMirror @codemirror/lang-sql 方言键 */
export type CodeMirrorSqlDialectKey = 'mysql' | 'mariadb' | 'postgresql' | 'sqlite' | 'mssql' | 'standard';

/** 方言选项（供 UI 下拉） */
export interface SqlDialectOption {
  id: SqlDialectId
  /** i18n 键后缀，如 dialects.mysql */
  labelKey: string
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
 * 校验方言 ID 是否合法，非法时回退 mysql
 * @param value 任意输入
 */
export function normalizeDialect(value: unknown): SqlDialectId {
  if (typeof value === 'string' && SQL_DIALECT_OPTIONS.some(d => d.id === value)) {
    return value as SqlDialectId;
  }
  return 'mysql';
}
