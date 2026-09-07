// @author ixxxxoooo
/**
 * 日历插件的核心逻辑模块（公历/农历/节气/法定节假日/倒计时）
 * 基于 tyme4ts（MIT）实现农历与节气计算，法定节假日数据随库内置（2002-2026）。
 */

import { SolarDay, type LunarDay } from 'tyme4ts';

/** 生肖映射（地支 → 生肖） */
const ZODIAC_MAP: Record<string, string> = {
  子: '鼠', 丑: '牛', 寅: '虎', 卯: '兔', 辰: '龙', 巳: '蛇',
  午: '马', 未: '羊', 申: '猴', 酉: '鸡', 戌: '狗', 亥: '猪',
};

/**
 * 法定节假日扩展表 — tyme4ts 内置数据覆盖 2002-2026
 * 2027 起官方安排公布前仅收录固定节日日期（调休补班待官方公布后补充）。
 * 结构：{ year, month, day, name, work }，work=true 表示调休补班日。
 */
export interface ExtraHoliday {
  year: number;
  month: number;
  day: number;
  name: string;
  work: boolean;
}

/** 法定节假日扩展数据（按官方通知逐年补充） */
export const EXTRA_HOLIDAYS: ExtraHoliday[] = [
  // 2027（以国务院办公厅正式通知为准，此处为节日固定日期）
  { year: 2027, month: 1, day: 1, name: '元旦', work: false },
  { year: 2027, month: 2, day: 6, name: '春节', work: false },
  { year: 2027, month: 4, day: 5, name: '清明节', work: false },
  { year: 2027, month: 5, day: 1, name: '劳动节', work: false },
  { year: 2027, month: 6, day: 9, name: '端午节', work: false },
  { year: 2027, month: 9, day: 15, name: '中秋节', work: false },
  { year: 2027, month: 10, day: 1, name: '国庆节', work: false },
];

/**
 * 查找扩展表中的节假日信息
 * @param year 公历年
 * @param month 公历月
 * @param day 公历日
 * @returns 扩展节假日或 null
 */
export function findExtraHoliday(year: number, month: number, day: number): ExtraHoliday | null {
  return (
    EXTRA_HOLIDAYS.find(
      (h) => h.year === year && h.month === month && h.day === day,
    ) ?? null
  );
}

/** 周起始日：0=周日（与中国日历习惯一致） */
export const WEEK_START = 0;
/** 网格总格数（6 行 × 7 列） */
export const GRID_CELLS = 42;

/** 单个日期格的数据 */
export interface DayCellData {
  /** 公历年 */
  year: number;
  /** 公历月（1-12） */
  month: number;
  /** 公历日 */
  day: number;
  /** 是否属于当月 */
  inMonth: boolean;
  /** 是否今天 */
  isToday: boolean;
  /** 是否周末（周六/周日） */
  isWeekend: boolean;
  /** 农历日（初一/初二…廿九/三十） */
  lunarDay: string;
  /** 农历月（如 正月/二月/闰四月） */
  lunarMonth: string;
  /** 是否闰月 */
  isLeap: boolean;
  /** 节气名（当天为节气时返回，否则空串） */
  term: string;
  /** 传统节日（农历节日，如春节/端午），无则空串 */
  festival: string;
  /** 法定节假日名（如 国庆节），无则空串 */
  holiday: string;
  /** 是否调休补班日 */
  isWorkday: boolean;
  /** 生肖（如 马） */
  zodiac: string;
  /** 干支年（如 丙午） */
  ganzhi: string;
  /** 宜 */
  recommends: string[];
  /** 忌 */
  avoids: string[];
}

/**
 * 解析某一天的公历/农历/节气/节假日信息
 * @param solar SolarDay 实例
 * @param today 今日日期（2026-09-07 的 Date），用于判断 isToday
 * @returns DayCellData
 */
export function buildDayCell(solar: SolarDay, today: Date): DayCellData {
  const y = solar.getYear();
  const m = solar.getMonth();
  const d = solar.getDay();

  const lunar: LunarDay = solar.getLunarDay();
  const lunarMonth = lunar.getLunarMonth();
  const term = solar.getTerm();
  const legal = solar.getLegalHoliday();
  const extra = legal ? null : findExtraHoliday(y, m, d);
  const holidayName = legal?.getName() ?? extra?.name ?? '';
  const isWorkday = legal ? legal.isWork() : (extra?.work ?? false);

  const lunarFestival = lunar.getFestival();
  const solarFestival = solar.getFestival();

  // 生肖取年地支
  const branchName = lunar.getYearSixtyCycle().getEarthBranch().getName();
  const zodiac = ZODIAC_MAP[branchName] ?? '';
  const ganzhi = lunar.getYearSixtyCycle().getName();

  const isToday =
    y === today.getFullYear() &&
    m === today.getMonth() + 1 &&
    d === today.getDate();

  const weekIndex = solar.getWeek().getIndex();

  // 公历节日优先展示，其次农历节日
  let festival = '';
  const festivalNames: string[] = [];
  if (solarFestival?.getName()) festivalNames.push(solarFestival.getName());
  if (lunarFestival?.getName()) festivalNames.push(lunarFestival.getName());
  festival = festivalNames.join('·');

  return {
    year: y,
    month: m,
    day: d,
    inMonth: true,
    isToday,
    isWeekend: weekIndex === 0 || weekIndex === 6,
    lunarDay: lunar.getName(),
    lunarMonth: lunarMonth.getName(),
    isLeap: lunarMonth.isLeap(),
    term: term?.getName() ?? '',
    festival,
    holiday: holidayName,
    isWorkday,
    zodiac,
    ganzhi,
    recommends: lunar.getRecommends().map((r) => r.getName()),
    avoids: lunar.getAvoids().map((r) => r.getName()),
  };
}

/**
 * 生成某个月的日历网格（固定 6 行 × 7 列）
 * @param year 公历年
 * @param month 公历月（1-12）
 * @param today 今日 Date
 * @returns 42 个格子数据
 */
export function buildMonthGrid(year: number, month: number, today: Date): DayCellData[] {
  // 当月 1 日
  const first = SolarDay.fromYmd(year, month, 1);
  // 1 日星期索引（0=周日）——决定前面补多少个上月日期
  const leading = first.getWeek().getIndex() - WEEK_START;

  // 从「当月1日 - leading 天」开始
  let cursor = first.next(-leading);
  const cells: DayCellData[] = [];

  for (let i = 0; i < GRID_CELLS; i += 1) {
    const cell = buildDayCell(cursor, today);
    cell.inMonth = cell.month === month && cell.year === year;
    cells.push(cell);
    cursor = cursor.next(1);
  }

  return cells;
}

/**
 * 获取下一个法定节假日（从今天起，含今天）
 * @param today 起始日
 * @returns { name, startDay, remainingDays, totalDays } 找不到返回 null
 */
export function findNextHoliday(today: Date): {
  name: string;
  startDay: number;
  startMonth: number;
  startYear: number;
  remainingDays: number;
  totalDays: number;
} | null {
  let cursor = SolarDay.fromYmd(today.getFullYear(), today.getMonth() + 1, today.getDate());
  // 最多搜索 400 天，防止数据缺失时死循环
  for (let offset = 0; offset <= 400; offset += 1) {
    const legal = cursor.getLegalHoliday();
    const extra = legal ? null : findExtraHoliday(cursor.getYear(), cursor.getMonth(), cursor.getDay());
    const isHolidayDay = legal ? !legal.isWork() : (extra?.work === false);
    if (isHolidayDay) {
      // 计算连休总天数
      let total = 0;
      let probe = cursor;
      for (let step = 0; step < 30; step += 1) {
        const pLegal = probe.getLegalHoliday();
        const pExtra = pLegal ? null : findExtraHoliday(probe.getYear(), probe.getMonth(), probe.getDay());
        const pIsHoliday = pLegal ? !pLegal.isWork() : (pExtra?.work === false);
        if (!pIsHoliday) break;
        total += 1;
        probe = probe.next(1);
      }
      return {
        name: legal?.getName() ?? extra?.name ?? '',
        startDay: cursor.getDay(),
        startMonth: cursor.getMonth(),
        startYear: cursor.getYear(),
        remainingDays: offset,
        totalDays: total,
      };
    }
    cursor = cursor.next(1);
  }
  return null;
}

/**
 * 判断某年是否为闰年
 * @param year 公历年
 * @returns 是否闰年
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * 格式化倒计时文案参数（供 i18n 使用）
 * @param days 距假期天数
 * @returns 剩余天数字符串
 */
export function formatRemaining(days: number): string {
  if (days <= 0) return '0';
  return String(days);
}

/**
 * 获取某一天需要提醒的节假日（用于「假期提醒」）
 * 规则：在放假前一天与放假当天各提醒一次
 * @param day SolarDay 实例
 * @param now 当前时间（用于判断是否到达提醒时机，可注入便于测试）
 * @returns 是否需要提醒
 */
export function shouldRemindHoliday(day: SolarDay, now: Date): boolean {
  const legal = day.getLegalHoliday();
  const extra = legal ? null : findExtraHoliday(day.getYear(), day.getMonth(), day.getDay());
  if (!legal && !extra) return false;
  // 调休补班日不提醒
  if (legal?.isWork() || extra?.work) return false;

  // 若今天就是假期，直接提醒
  if (
    day.getYear() === now.getFullYear() &&
    day.getMonth() === now.getMonth() + 1 &&
    day.getDay() === now.getDate()
  ) {
    return true;
  }

  // 判断「明天是假期」且今天是工作日（提前一天提醒）
  const tomorrow = day.next(1);
  const tLegal = tomorrow.getLegalHoliday();
  const tExtra = tLegal ? null : findExtraHoliday(tomorrow.getYear(), tomorrow.getMonth(), tomorrow.getDay());
  const tomorrowIsHoliday = tLegal ? !tLegal.isWork() : (tExtra?.work === false);
  if (
    tomorrowIsHoliday &&
    day.getYear() === now.getFullYear() &&
    day.getMonth() === now.getMonth() + 1 &&
    day.getDay() === now.getDate()
  ) {
    return true;
  }

  return false;
}

/**
 * 计算「今天」是否为需要展示的假日（公历/农历节日或法定节假日）
 * @param cell 日期格数据
 * @returns 展示用的节日文案（空表示无）
 */
export function holidayDisplay(cell: DayCellData): string {
  return cell.holiday || cell.festival || '';
}