// @author ixxxxoooo
// 时间戳 / 日期解析工具

/** 输入类型 */
export type TimestampInputType = 'timestamp' | 'date' | 'empty';

/**
 * 判断输入类型
 * @param raw 输入文本
 * @returns 'timestamp' | 'date' | 'empty'
 */
export function detectInputType(raw: string): TimestampInputType {
  const trimmed = raw.trim();
  if (!trimmed)
    return 'empty';
  // 纯数字（含可选负号）视为时间戳
  if (/^-?\d+$/.test(trimmed))
    return 'timestamp';
  // 常见日期格式（含分隔符 / 空格 / 冒号 / T / Z）视为日期
  if (/[-/:TZ\s]/.test(trimmed))
    return 'date';
  return 'empty';
}

/** 秒/毫秒时间戳的分界值：低于该值按秒处理 */
const SECONDS_UPPER_BOUND = 1_000_000_000_000; // 1e12，毫秒级约从 2001-09 起

/**
 * 将数值时间戳解析为毫秒
 * @param value 数值时间戳（秒或毫秒）
 * @returns 毫秒时间戳
 */
export function timestampToMillis(value: number): number {
  // 现代毫秒时间戳（>= 1e12，约 2001-09 后）保持不变；
  // 其余（含秒级与现代之前的毫秒）统一按秒处理放大
  const abs = Math.abs(value);
  if (abs >= SECONDS_UPPER_BOUND) {
    return value;
  }
  return value * 1000;
}

/**
 * 将输入文本解析为 Date
 * @param raw 输入文本（时间戳或日期字符串）
 * @returns 解析成功返回 Date，失败返回 null
 */
export function parseTimestampInput(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed)
    return null;

  if (detectInputType(trimmed) === 'timestamp') {
    const value = Number(trimmed);
    if (!Number.isFinite(value))
      return null;
    const ms = timestampToMillis(value);
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // 日期字符串：兼容斜杠分隔
  const normalized = trimmed.replace(/\//g, '-');
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}
