// @author ixxxxoooo
import type { SqlWork } from './sqlWorkerClient';
import { formatSql, minifySql } from './sqlFormatUtils';

globalThis.onmessage = (event: MessageEvent<SqlWork>) => {
  try {
    const { sql, dialect, indent, mode } = event.data;
    if (typeof sql !== 'string')
      throw new TypeError('Invalid SQL input');
    const result = mode === 'minify' ? minifySql(sql, dialect) : formatSql(sql, dialect, indent);
    globalThis.postMessage({ result });
  }
  catch (error: unknown) {
    globalThis.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
