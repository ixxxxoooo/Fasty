// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import {
  collapseSqlWhitespace,
  formatSql,
  minifySql,
  normalizeDialect,
  toCodeMirrorDialect,
  toFormatterLanguage,
} from '../sqlFormatUtils';

describe('toFormatterLanguage', () => {
  it('starRocks 应映射为 mysql', () => {
    expect(toFormatterLanguage('starrocks')).toBe('mysql');
  });

  it('presto 应映射为 trino', () => {
    expect(toFormatterLanguage('presto')).toBe('trino');
  });

  it('tiDB / Spark 应保留原方言', () => {
    expect(toFormatterLanguage('tidb')).toBe('tidb');
    expect(toFormatterLanguage('spark')).toBe('spark');
  });
});

describe('toCodeMirrorDialect', () => {
  it('mySQL 系应使用 mysql 高亮', () => {
    expect(toCodeMirrorDialect('mysql')).toBe('mysql');
    expect(toCodeMirrorDialect('tidb')).toBe('mysql');
    expect(toCodeMirrorDialect('starrocks')).toBe('mysql');
    expect(toCodeMirrorDialect('spark')).toBe('mysql');
  });

  it('presto/Trino 应使用 standard 高亮', () => {
    expect(toCodeMirrorDialect('presto')).toBe('standard');
    expect(toCodeMirrorDialect('trino')).toBe('standard');
  });
});

describe('formatSql', () => {
  it('应格式化简单 SELECT 并大写关键字', () => {
    const out = formatSql('select id,name from users where id=1', 'mysql', 2);
    expect(out).toContain('SELECT');
    expect(out).toContain('FROM');
    expect(out).toContain('WHERE');
    expect(out.split('\n').length).toBeGreaterThan(1);
  });

  it('空内容应返回空字符串', () => {
    expect(formatSql('   ', 'mysql')).toBe('');
  });

  it('应支持 TiDB / Spark / Presto 方言不抛错', () => {
    const sql = 'select * from t where a in (1,2,3)';
    expect(() => formatSql(sql, 'tidb')).not.toThrow();
    expect(() => formatSql(sql, 'spark')).not.toThrow();
    expect(() => formatSql(sql, 'presto')).not.toThrow();
    expect(() => formatSql(sql, 'starrocks')).not.toThrow();
  });

  it('缩进 4 空格应生效', () => {
    const out = formatSql('select a from t', 'mysql', 4);
    const lines = out.split('\n');
    const indented = lines.find(l => l.startsWith('    '));
    expect(indented).toBeTruthy();
  });
});

describe('minifySql / collapseSqlWhitespace', () => {
  it('应压缩空白并保留字符串内容', () => {
    const sql = `SELECT  name
      FROM users
      WHERE name = 'hello   world'`;
    const min = minifySql(sql, 'mysql');
    expect(min).toContain('\'hello   world\'');
    expect(min).not.toMatch(/\n/);
    expect(min.toUpperCase()).toContain('SELECT');
  });

  it('collapseSqlWhitespace 应折叠普通空白', () => {
    expect(collapseSqlWhitespace('a   b\n\tc')).toBe('a b c');
  });

  it('空内容压缩应返回空字符串', () => {
    expect(minifySql('  ', 'mysql')).toBe('');
  });
});

describe('normalizeDialect', () => {
  it('合法方言原样返回', () => {
    expect(normalizeDialect('spark')).toBe('spark');
  });

  it('非法值回退 mysql', () => {
    expect(normalizeDialect('oracle')).toBe('mysql');
    expect(normalizeDialect(null)).toBe('mysql');
  });
});

describe('comment boundaries', () => {
  it('preserves the newline terminating a line comment', () => {
    expect(minifySql('select 1; -- first query\nselect 2;')).toContain('-- first query\nSELECT 2;');
  });
  it('preserves comment-like text inside strings and block comments', () => {
    expect(collapseSqlWhitespace('select \'-- x\', \'a  b\'; /* keep  hint */ select 2')).toBe(
      'select \'-- x\', \'a  b\'; /* keep  hint */ select 2',
    );
  });
});
