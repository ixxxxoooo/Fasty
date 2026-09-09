// @author ixxxxoooo
/**
 * 翻页时钟时间与日期格式化工具
 */

export interface TimeDigits {
  hours: string
  minutes: string
  seconds: string
  ampm: string
}

export interface DateDisplay {
  year: string
  month: string
  day: string
  dayOfWeekKey: 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'
}

const DAY_KEYS: Array<'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat'> = [
  'sun',
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
];

/**
 * 格式化时分秒
 * @param date 时间对象
 * @param hour12 是否为 12 小时制
 */
export function formatTimeDigits(date: Date, hour12 = false): TimeDigits {
  let h = date.getHours();
  let ampm = '';

  if (hour12) {
    ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0)
      h = 12;
  }

  const hours = String(h).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  return { hours, minutes, seconds, ampm };
}

/**
 * 格式化日期信息
 * @param date 日期对象
 */
export function formatDisplayDate(date: Date): DateDisplay {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const dayOfWeekKey = DAY_KEYS[date.getDay()] ?? 'sun';

  return { year, month, day, dayOfWeekKey };
}
