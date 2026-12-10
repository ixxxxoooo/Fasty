import type { HolidayDataMap } from '../lunarUtils';
import { SolarDay } from 'tyme4ts';
// @author ixxxxoooo
import { describe, expect, it } from 'vitest';
import {
  buildDayCell,
  buildMonthGrid,
  findNextHoliday,
  getHolidayName,
  getLunarFestival,
  getSolarFestival,
  isLeapYear,
  isOffDay,
} from '../lunarUtils';

/** 模拟 timor.tech API 返回的 2027 春节/中秋数据 */
const mock2027: HolidayDataMap = {
  '2027-02-06': { holiday: true, name: '春节', date: '2027-02-06' },
  '2027-02-07': { holiday: true, name: '春节', date: '2027-02-07' },
  '2027-02-08': { holiday: true, name: '春节', date: '2027-02-08' },
  '2027-09-15': { holiday: true, name: '中秋节', date: '2027-09-15' },
  '2027-09-16': { holiday: true, name: '中秋节', date: '2027-09-16' },
};

describe('lunarUtils', () => {
  /** 生成公历 2026 年日历网格 */
  it('buildMonthGrid 应生成 42 格且首格为上月补位', () => {
    const grid = buildMonthGrid(2026, 9, new Date(2026, 8, 7));
    expect(grid.length).toBe(42);
    expect(grid[0].inMonth).toBe(false);
    expect(grid[0].day).toBe(30);
    expect(grid[0].month).toBe(8);
  });

  /** 标记今天 */
  it('buildMonthGrid 应标记今天', () => {
    const grid = buildMonthGrid(2026, 9, new Date(2026, 8, 7));
    const today = grid.find(c => c.isToday);
    expect(today?.day).toBe(7);
    expect(today?.lunarDay).toBe('廿六');
  });

  /** 农历与节气 */
  it('buildDayCell 应返回农历与节气', () => {
    const cell = buildDayCell(SolarDay.fromYmd(2026, 2, 17), new Date(2026, 1, 17));
    expect(cell.lunarDay).toBe('初一');
    expect(cell.holiday).toBe('春节');
  });

  /** 节气仅当天显示（立春=2026-02-04） */
  it('buildDayCell 仅在节气当天显示节气名', () => {
    const termDay = buildDayCell(SolarDay.fromYmd(2026, 2, 4), new Date(2026, 1, 4));
    expect(termDay.term).toBe('立春');
    // 非节气当天不应显示所处区间的节气名
    const normalDay = buildDayCell(SolarDay.fromYmd(2026, 2, 5), new Date(2026, 1, 5));
    expect(normalDay.term).toBe('');
    // 白露 = 2026-09-07
    const baiLu = buildDayCell(SolarDay.fromYmd(2026, 9, 7), new Date(2026, 8, 7));
    expect(baiLu.term).toBe('白露');
    // 9/8 非节气当天
    const dayAfter = buildDayCell(SolarDay.fromYmd(2026, 9, 8), new Date(2026, 8, 8));
    expect(dayAfter.term).toBe('');
  });

  /** 法定节假日 + 调休补班 */
  it('buildDayCell 应识别节假日与调休', () => {
    const oct1 = buildDayCell(SolarDay.fromYmd(2026, 10, 1), new Date(2026, 9, 1));
    expect(oct1.holiday).toBe('国庆节');
    expect(oct1.isWorkday).toBe(false);
  });

  /** 农历节日规则表：元宵/七夕/除夕 */
  it('getLunarFestival 应识别农历传统节日', () => {
    const yuanxiao = getLunarFestival(SolarDay.fromYmd(2026, 3, 3).getLunarDay());
    expect(yuanxiao).toBe('元宵节');
    const qixi = getLunarFestival(SolarDay.fromYmd(2026, 8, 19).getLunarDay());
    expect(qixi).toBe('七夕节');
    const eve = getLunarFestival(SolarDay.fromYmd(2026, 2, 16).getLunarDay());
    expect(eve).toBe('除夕');
  });

  /** 公历节日规则表 */
  it('getSolarFestival 应识别公历节日', () => {
    expect(getSolarFestival(10, 1)).toBe('国庆节');
    expect(getSolarFestival(6, 1)).toBe('儿童节');
    expect(getSolarFestival(6, 2)).toBe('');
  });

  /** 公共 API 数据应合并到日期格 */
  it('buildDayCell 应使用 API 数据标记 2027 春节', () => {
    const cell = buildDayCell(SolarDay.fromYmd(2027, 2, 6), new Date(2027, 1, 6), mock2027);
    expect(cell.holiday).toBe('春节');
    expect(cell.isWorkday).toBe(false);
  });

  /** 下一个假期（含 API 数据） */
  it('findNextHoliday 应使用 API 数据找到 2027 中秋', () => {
    const next = findNextHoliday(new Date(2027, 8, 7), mock2027);
    expect(next?.name).toBe('中秋节');
    expect(next?.remainingDays).toBe(8);
  });

  /** 放假/补班判断 */
  it('isOffDay 应区分放假日与补班日', () => {
    const workday = SolarDay.fromYmd(2026, 9, 7);
    expect(isOffDay(workday)).toBe(false);
    const holiday = SolarDay.fromYmd(2026, 10, 1);
    expect(isOffDay(holiday)).toBe(true);
  });

  /** 节日名获取 */
  it('getHolidayName 应返回节日名', () => {
    expect(getHolidayName(SolarDay.fromYmd(2026, 10, 1))).toBe('国庆节');
  });

  /** 闰年判断 */
  it('isLeapYear 应正确判断闰年', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });
});

describe('buildMonthGrid 周起始日', () => {
  it('周一开头时首格必为周一，且 1 号落在正确列', () => {
    // 2026-09-01 为周二
    const grid = buildMonthGrid(2026, 9, new Date(2026, 8, 7), {}, 1);
    expect(SolarDay.fromYmd(grid[0].year, grid[0].month, grid[0].day).getWeek().getIndex()).toBe(1);
    const firstIdx = grid.findIndex(c => c.inMonth && c.day === 1);
    expect(firstIdx).toBe(1);
  });

  it('周日开头时首格必为周日', () => {
    const grid = buildMonthGrid(2026, 9, new Date(2026, 8, 7), {}, 0);
    expect(SolarDay.fromYmd(grid[0].year, grid[0].month, grid[0].day).getWeek().getIndex()).toBe(0);
    expect(grid.findIndex(c => c.inMonth && c.day === 1)).toBe(2);
  });

  it('在线节假日数据（含调休补班）优先于内置', () => {
    const data = {
      '2026-09-12': { holiday: false, name: '测试调休', date: '2026-09-12' },
      '2026-09-14': { holiday: true, name: '测试假日', date: '2026-09-14' },
    };
    const grid = buildMonthGrid(2026, 9, new Date(2026, 8, 7), data, 0);
    const work = grid.find(c => c.inMonth && c.day === 12);
    const off = grid.find(c => c.inMonth && c.day === 14);
    expect(work?.isWorkday).toBe(true);
    expect(off?.holiday).toBe('测试假日');
  });
});
