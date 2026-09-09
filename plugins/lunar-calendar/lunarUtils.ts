// @author ixxxxoooo
/**
 * 日历插件的核心逻辑模块（公历/农历/节气/节日/倒计时）
 *
 * 数据来源设计（第三方插件立场，不内置逐年数据表）：
 * - 农历换算 / 节气 / 干支 / 宜忌：tyme4ts（纯算法，任何年份可用）
 * - 农历传统节日：固定历法规则映射（如 正月初一=春节），非逐年数据
 * - 法定节假日（含调休）：由插件调用公共 API（timor.tech）按年拉取并传入
 */

import type { LunarDay } from 'tyme4ts';
import { SolarDay } from 'tyme4ts';

/** 生肖映射（地支 → 生肖） */
const ZODIAC_MAP: Record<string, string> = {
  子: '鼠',
  丑: '牛',
  寅: '虎',
  卯: '兔',
  辰: '龙',
  巳: '蛇',
  午: '马',
  未: '羊',
  申: '猴',
  酉: '鸡',
  戌: '狗',
  亥: '猪',
};

/** 周起始日：0=周日（与中国日历习惯一致） */
export const WEEK_START = 0;
/** 网格总格数（6 行 × 7 列） */
export const GRID_CELLS = 42;

/**
 * 农历传统节日规则表（固定历法规则，非逐年数据）
 * key 格式: "月-日"，月为农历月（负数为闰月），日为农历日
 * 除夕不在此表，按「腊月最后一天」动态判定
 */
const LUNAR_FESTIVAL_RULES: Record<string, string> = {
  '1-1': '春节',
  '1-15': '元宵节',
  '2-2': '龙抬头',
  '3-3': '上巳节',
  '5-5': '端午节',
  '7-7': '七夕节',
  '7-15': '中元节',
  '8-15': '中秋节',
  '9-9': '重阳节',
  '10-1': '寒衣节',
  '12-8': '腊八节',
};

/**
 * 公历传统节日规则表（固定日期，非逐年数据）
 * key 格式: "月-日"
 */
const SOLAR_FESTIVAL_RULES: Record<string, string> = {
  '1-1': '元旦',
  '2-14': '情人节',
  '3-8': '妇女节',
  '3-12': '植树节',
  '5-1': '劳动节',
  '5-4': '青年节',
  '6-1': '儿童节',
  '7-1': '建党节',
  '8-1': '建军节',
  '9-10': '教师节',
  '10-1': '国庆节',
  '12-25': '圣诞节',
};

/** 单个日期格的数据 */
export interface DayCellData {
  /** 公历年 */
  year: number
  /** 公历月（1-12） */
  month: number
  /** 公历日 */
  day: number
  /** 是否属于当月 */
  inMonth: boolean
  /** 是否今天 */
  isToday: boolean
  /** 是否周末（周六/周日） */
  isWeekend: boolean
  /** 农历日（初一/初二…廿九/三十） */
  lunarDay: string
  /** 农历月（如 正月/二月/闰四月） */
  lunarMonth: string
  /** 是否闰月 */
  isLeap: boolean
  /** 节气名（当天为节气时返回，否则空串） */
  term: string
  /** 传统节日（公历/农历节日），无则空串 */
  festival: string
  /** 法定节假日名（如 国庆节），无则空串 */
  holiday: string
  /** 是否调休补班日 */
  isWorkday: boolean
  /** 生肖（如 马） */
  zodiac: string
  /** 干支年（如 丙午） */
  ganzhi: string
  /** 宜 */
  recommends: string[]
  /** 忌 */
  avoids: string[]
}

/**
 * 公共 API 拉取的法定节假日条目（timor.tech 格式）
 * holiday=true 表示放假，false 表示调休补班
 */
export interface ApiHolidayItem {
  holiday: boolean
  name?: string
  date: string
  after?: boolean
  target?: string
}

/** 法定节假日数据源（按公历日期 "YYYY-MM-DD" → 条目） */
export type HolidayDataMap = Record<string, ApiHolidayItem>;

/**
 * 判断某天是否为腊月最后一天（除夕）
 * @param lunar 农历日
 * @returns 是否除夕
 */
function isEveDay(lunar: LunarDay): boolean {
  const month = lunar.getLunarMonth();
  return month.getMonthWithLeap() === 12 && lunar.getDay() === month.getDayCount();
}

/**
 * 获取农历传统节日名（含除夕动态判定）
 * @param lunar 农历日
 * @returns 节日名或空串
 */
export function getLunarFestival(lunar: LunarDay): string {
  const month = lunar.getLunarMonth();
  const monthNum = month.getMonthWithLeap();
  const dayNum = lunar.getDay();
  if (isEveDay(lunar))
    return '除夕';
  return LUNAR_FESTIVAL_RULES[`${monthNum}-${dayNum}`] ?? '';
}

/**
 * 获取公历传统节日名
 * @param month 公历月
 * @param day 公历日
 * @returns 节日名或空串
 */
export function getSolarFestival(month: number, day: number): string {
  return SOLAR_FESTIVAL_RULES[`${month}-${day}`] ?? '';
}

/**
 * 解析某一天的公历/农历/节气/节日信息
 * @param solar SolarDay 实例
 * @param today 今日日期（用于判断 isToday）
 * @param holidayData 可选：公共 API 拉取的法定节假日数据（按日期索引）
 * @returns DayCellData
 */
export function buildDayCell(solar: SolarDay, today: Date, holidayData: HolidayDataMap = {}): DayCellData {
  const y = solar.getYear();
  const m = solar.getMonth();
  const d = solar.getDay();

  const lunar: LunarDay = solar.getLunarDay();
  const lunarMonth = lunar.getLunarMonth();
  // 仅当天恰好是节气日时才显示（getTerm() 返回的是所处节气区间，需比对公历日期）
  const termObj = solar.getTerm();
  const termSolar = termObj?.getSolarDay();
  const isTermToday = termSolar
    ? termSolar.getYear() === y && termSolar.getMonth() === m && termSolar.getDay() === d
    : false;
  const term = isTermToday ? termObj.getName() : '';

  // 法定节假日：优先公共 API 数据，缺失时回退 tyme4ts 内置（2002-2026）
  const apiHoliday = holidayData[`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`];
  let holidayName = '';
  let isWorkday = false;
  if (apiHoliday) {
    holidayName = apiHoliday.name ?? '';
    isWorkday = !apiHoliday.holiday;
  }
  else {
    const legal = solar.getLegalHoliday();
    holidayName = legal?.getName() ?? '';
    isWorkday = legal?.isWork() ?? false;
  }

  // 传统节日（公历节日优先，其次农历节日；节假日当日优先显示假期名）
  const solarFestival = getSolarFestival(m, d);
  const lunarFestival = getLunarFestival(lunar);
  const festivalName = holidayName ? '' : solarFestival || lunarFestival;

  // 生肖取年地支
  const branchName = lunar.getYearSixtyCycle().getEarthBranch().getName();
  const zodiac = ZODIAC_MAP[branchName] ?? '';
  const ganzhi = lunar.getYearSixtyCycle().getName();

  const isToday = y === today.getFullYear() && m === today.getMonth() + 1 && d === today.getDate();

  const weekIndex = solar.getWeek().getIndex();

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
    term,
    festival: festivalName,
    holiday: holidayName,
    isWorkday,
    zodiac,
    ganzhi,
    recommends: lunar.getRecommends().map(r => r.getName()),
    avoids: lunar.getAvoids().map(r => r.getName()),
  };
}

/**
 * 生成某个月的日历网格（固定 6 行 × 7 列）
 * @param year 公历年
 * @param month 公历月（1-12）
 * @param today 今日 Date
 * @param holidayData 可选：公共 API 拉取的法定节假日数据
 * @returns 42 个格子数据
 */
export function buildMonthGrid(
  year: number,
  month: number,
  today: Date,
  holidayData: HolidayDataMap = {},
): DayCellData[] {
  // 当月 1 日
  const first = SolarDay.fromYmd(year, month, 1);
  // 1 日星期索引（0=周日）——决定前面补多少个上月日期
  const leading = first.getWeek().getIndex() - WEEK_START;

  // 从「当月1日 - leading 天」开始
  let cursor = first.next(-leading);
  const cells: DayCellData[] = [];

  for (let i = 0; i < GRID_CELLS; i += 1) {
    const cell = buildDayCell(cursor, today, holidayData);
    cell.inMonth = cell.month === month && cell.year === year;
    cells.push(cell);
    cursor = cursor.next(1);
  }

  return cells;
}

/**
 * 获取下一个法定节假日（从今天起，含今天）
 * @param today 起始日
 * @param holidayData 可选：公共 API 拉取的法定节假日数据
 * @returns { name, startDay, remainingDays, totalDays } 找不到返回 null
 */
export function findNextHoliday(
  today: Date,
  holidayData: HolidayDataMap = {},
): {
  name: string
  startDay: number
  startMonth: number
  startYear: number
  remainingDays: number
  totalDays: number
} | null {
  let cursor = SolarDay.fromYmd(today.getFullYear(), today.getMonth() + 1, today.getDate());
  // 最多搜索 400 天，防止数据缺失时死循环
  for (let offset = 0; offset <= 400; offset += 1) {
    const isHolidayDay = isOffDay(cursor, holidayData);
    if (isHolidayDay) {
      // 计算连休总天数
      let total = 0;
      let probe = cursor;
      for (let step = 0; step < 30; step += 1) {
        if (!isOffDay(probe, holidayData))
          break;
        total += 1;
        probe = probe.next(1);
      }
      return {
        name: getHolidayName(cursor, holidayData),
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
 * 判断某天是否为放假日（非补班日）
 * @param solar SolarDay
 * @param holidayData 法定节假日数据
 * @returns 是否放假日
 */
export function isOffDay(solar: SolarDay, holidayData: HolidayDataMap = {}): boolean {
  const y = solar.getYear();
  const m = solar.getMonth();
  const d = solar.getDay();
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const apiHoliday = holidayData[key];
  if (apiHoliday) {
    return apiHoliday.holiday === true;
  }
  const legal = solar.getLegalHoliday();
  return legal ? !legal.isWork() : false;
}

/**
 * 获取某天的法定节假日名称
 * @param solar SolarDay
 * @param holidayData 法定节假日数据
 * @returns 节日名或空串
 */
export function getHolidayName(solar: SolarDay, holidayData: HolidayDataMap = {}): string {
  const y = solar.getYear();
  const m = solar.getMonth();
  const d = solar.getDay();
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const apiHoliday = holidayData[key];
  if (apiHoliday?.name)
    return apiHoliday.name;
  return solar.getLegalHoliday()?.getName() ?? '';
}

/**
 * 判断某年是否为闰年
 * @param year 公历年
 * @returns 是否闰年
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
