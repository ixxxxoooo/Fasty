// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import { detectInputType, formatRelativeTime, parseTimestampInput, timestampToMillis } from '../time';

describe('detectInputType', () => {
  it('空输入返回 empty', () => {
    expect(detectInputType('')).toBe('empty');
    expect(detectInputType('   ')).toBe('empty');
  });

  it('纯数字识别为时间戳', () => {
    expect(detectInputType('1704067200')).toBe('timestamp');
    expect(detectInputType('1704067200000')).toBe('timestamp');
  });

  it('负数时间戳识别为时间戳', () => {
    expect(detectInputType('-86400')).toBe('timestamp');
    expect(detectInputType('-1')).toBe('timestamp');
  });

  it('日期字符串识别为 date', () => {
    expect(detectInputType('2026-09-05')).toBe('date');
    expect(detectInputType('2026-09-05 12:00:00')).toBe('date');
    expect(detectInputType('2026/09/05')).toBe('date');
    expect(detectInputType('2026-09-05T12:00:00Z')).toBe('date');
  });
});

describe('timestampToMillis', () => {
  it('秒级时间戳应乘以 1000', () => {
    expect(timestampToMillis(1704067200)).toBe(1704067200000);
    // 10 位及以上秒级（如 9999999999 → 2033 年）
    expect(timestampToMillis(9999999999)).toBe(9999999999000);
  });

  it('毫秒级时间戳保持不变', () => {
    expect(timestampToMillis(1704067200000)).toBe(1704067200000);
  });

  it('负数秒级时间戳正确转换', () => {
    expect(timestampToMillis(-86400)).toBe(-86400000);
  });
});

describe('parseTimestampInput', () => {
  it('解析秒级时间戳', () => {
    const date = parseTimestampInput('1704067200');
    expect(date?.getTime()).toBe(1704067200000);
  });

  it('解析毫秒级时间戳', () => {
    const date = parseTimestampInput('1704067200000');
    expect(date?.getTime()).toBe(1704067200000);
  });

  it('解析负数时间戳（1970 年前）', () => {
    const date = parseTimestampInput('-86400');
    expect(date?.getTime()).toBe(-86400000);
    expect(date?.getUTCFullYear()).toBe(1969);
  });

  it('解析日期字符串', () => {
    const date = parseTimestampInput('2024-01-01 00:00:00');
    expect(date?.getFullYear()).toBe(2024);
  });

  it('解析斜杠分隔日期', () => {
    const date = parseTimestampInput('2026/09/05');
    expect(date?.getFullYear()).toBe(2026);
  });

  it('无效输入返回 null', () => {
    expect(parseTimestampInput('')).toBeNull();
    expect(parseTimestampInput('not-a-date')).toBeNull();
  });
});

describe('formatRelativeTime', () => {
  const NOW = new Date('2026-06-15T12:00:00').getTime();
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  it('无效时间戳返回空串', () => {
    expect(formatRelativeTime(0, 'en-US', NOW)).toBe('');
    expect(formatRelativeTime(Number.NaN, 'en-US', NOW)).toBe('');
  });

  it('按量级输出分钟 / 小时 / 天（英文）', () => {
    expect(formatRelativeTime(NOW - 5 * MINUTE, 'en-US', NOW)).toBe('5 minutes ago');
    expect(formatRelativeTime(NOW - 3 * HOUR, 'en-US', NOW)).toBe('3 hours ago');
    expect(formatRelativeTime(NOW - 4 * DAY, 'en-US', NOW)).toBe('4 days ago');
  });

  it('随 locale 本地化（中文）', () => {
    expect(formatRelativeTime(NOW - 5 * MINUTE, 'zh-CN', NOW)).toContain('分钟前');
  });

  it('未来时间按「刚刚」处理，超过 30 天回退为日期', () => {
    expect(formatRelativeTime(NOW + HOUR, 'en-US', NOW)).toBe(
      new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' }).format(0, 'second'),
    );
    expect(formatRelativeTime(new Date('2026-04-01T08:00:00').getTime(), 'en-US', NOW)).toBe('2026-04-01');
  });
});
