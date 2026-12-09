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

/** 相对时间：升级到日期展示的天数阈值 */
const RELATIVE_TIME_DATE_AFTER_DAYS = 30;
const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/**
 * 相对时间格式化（刚刚 / N 分钟前 / N 小时前 / N 天前 / yyyy-MM-dd）
 *
 * 基于 Intl.RelativeTimeFormat，文案随 locale 自动本地化，无需维护额外 i18n 键。
 *
 * @param ts 毫秒时间戳；为 0 / 非法时返回空串
 * @param locale 当前界面语言（如 zh-CN / en-US）
 * @param now 当前时间（便于测试）
 */
export function formatRelativeTime(ts: number, locale: string = 'en-US', now: number = Date.now()): string {
  if (!ts || !Number.isFinite(ts))
    return '';
  const diff = Math.max(0, now - ts);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (diff < MS_PER_MINUTE)
    return rtf.format(0, 'second');
  if (diff < MS_PER_HOUR)
    return rtf.format(-Math.floor(diff / MS_PER_MINUTE), 'minute');
  if (diff < MS_PER_DAY)
    return rtf.format(-Math.floor(diff / MS_PER_HOUR), 'hour');
  if (diff < RELATIVE_TIME_DATE_AFTER_DAYS * MS_PER_DAY)
    return rtf.format(-Math.floor(diff / MS_PER_DAY), 'day');
  const d = new Date(ts);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
