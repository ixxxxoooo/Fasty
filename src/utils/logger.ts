// @author ixxxxoooo
// 前端日志服务 — 统一日志输出，开发环境 console + 生产环境静默

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

const currentLevel: LogLevel = import.meta.env.DEV ? 'debug' : 'info';

/**
 * 判断当前日志级别是否应输出
 * @param level 日志级别
 */
function shouldLog(level: LogLevel): boolean {
  return LOG_LEVELS[level] >= LOG_LEVELS[currentLevel];
}

/**
 * 格式化日志消息
 * @param level 日志级别
 * @param module 模块名
 * @param message 消息内容
 */
function formatMessage(level: LogLevel, module: string, message: string): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level.toUpperCase()}] [${module}] ${message}`;
}

export const logger = {
  debug(module: string, message: string, ...args: unknown[]) {
    if (shouldLog('debug'))
      console.debug(formatMessage('debug', module, message), ...args);
  },
  info(module: string, message: string, ...args: unknown[]) {
    if (shouldLog('info'))
      console.info(formatMessage('info', module, message), ...args);
  },
  warn(module: string, message: string, ...args: unknown[]) {
    if (shouldLog('warn'))
      console.warn(formatMessage('warn', module, message), ...args);
  },
  error(module: string, message: string, ...args: unknown[]) {
    if (shouldLog('error'))
      console.error(formatMessage('error', module, message), ...args);
  },
};
