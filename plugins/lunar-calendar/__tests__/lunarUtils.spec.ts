// @author ixxxxoooo
import { describe, it, expect } from 'vitest';
import { SolarDay } from 'tyme4ts';
import {
  buildMonthGrid,
  buildDayCell,
  findNextHoliday,
  findExtraHoliday,
  shouldRemindHoliday,
  isLeapYear,
} from '../lunarUtils';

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
    const today = grid.find((c) => c.isToday);
    expect(today?.day).toBe(7);
    expect(today?.lunarDay).toBe('廿六');
  });

  /** 农历与节气 */
  it('buildDayCell 应返回农历与节气', () => {
    const cell = buildDayCell(SolarDay.fromYmd(2026, 2, 17), new Date(2026, 1, 17));
    expect(cell.lunarDay).toBe('初一');
    expect(cell.holiday).toBe('春节');
    expect(cell.term).toBe('立春');
  });

  /** 法定节假日 + 调休补班 */
  it('buildDayCell 应识别节假日与调休', () => {
    const oct1 = buildDayCell(SolarDay.fromYmd(2026, 10, 1), new Date(2026, 9, 1));
    expect(oct1.holiday).toBe('国庆节');
    expect(oct1.isWorkday).toBe(false);
  });

  /** 扩展表（2027 春节） */
  it('findExtraHoliday 应返回 2027 春节扩展数据', () => {
    const extra = findExtraHoliday(2027, 2, 6);
    expect(extra?.name).toBe('春节');
  });

  /** 下一个假期 */
  it('findNextHoliday 应返回距今天最近的假期', () => {
    const next = findNextHoliday(new Date(2026, 8, 7));
    expect(next?.name).toBe('中秋节');
    expect(next?.remainingDays).toBe(18);
  });

  /** 假期提醒：今天为假日应提醒 */
  it('shouldRemindHoliday 今天为节假日应提醒', () => {
    const now = new Date(2026, 9, 1);
    const day = SolarDay.fromYmd(2026, 10, 1);
    expect(shouldRemindHoliday(day, now)).toBe(true);
  });

  /** 假期提醒：普通工作日不提醒 */
  it('shouldRemindHoliday 普通工作日不提醒', () => {
    const now = new Date(2026, 9, 9);
    const day = SolarDay.fromYmd(2026, 10, 9);
    expect(shouldRemindHoliday(day, now)).toBe(false);
  });

  /** 闰年判断 */
  it('isLeapYear 应正确判断闰年', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
  });
});