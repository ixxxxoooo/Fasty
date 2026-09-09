// @author ixxxxoooo
// 农历日历节假日数据加载与假期提醒

import type { Ref } from 'vue';
import type { HolidayDataMap } from '../lunarUtils';
import { SolarDay } from 'tyme4ts';
import { onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { fasty } from '@/services/fasty-api';
import { logger } from '@/utils/logger';
import { fetchHolidayYear } from '../holidayApi';
import { getHolidayName, isOffDay } from '../lunarUtils';

export interface UseLunarCalendarHolidayOptions {
  remindEnabled: Ref<boolean>
  viewYear: Ref<number>
  saveSettings: () => void
}

export function useLunarCalendarHoliday(options: UseLunarCalendarHolidayOptions) {
  const { remindEnabled, viewYear, saveSettings } = options;
  const { t } = useI18n();

  /** 公共 API 拉取的法定节假日数据（按日期索引） */
  const holidayData = ref<HolidayDataMap>({});

  /** 提醒检查定时器 */
  let remindTimer: ReturnType<typeof setInterval> | null = null;
  /** 已提醒过的日期 key（防止重复通知） */
  const remindedKeys = new Set<string>();
  /** 当前查看年份的法定节假日是否已拉取 */
  const loadedYears = new Set<number>();

  /**
   * 检查今天/明天是否有假期，若有则发送系统通知
   */
  async function checkTodayHoliday(): Promise<void> {
    if (!remindEnabled.value)
      return;
    const now = new Date();
    const key = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
    if (remindedKeys.has(key))
      return;

    const todaySolar = SolarDay.fromYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
    if (isOffDay(todaySolar, holidayData.value)) {
      const name = getHolidayName(todaySolar, holidayData.value) || '假日';
      try {
        await fasty.showNotificationWithId(t('calendar.todayIsHoliday'), name, `lunar-holiday-${key}`);
        remindedKeys.add(key);
      }
      catch (e: unknown) {
        logger.debug('lunar-calendar', '发送假日通知失败', e);
      }
    }
  }

  /**
   * 确保某一年份的节假日数据已加载
   * @param year 公历年
   */
  async function ensureHolidayFor(year: number): Promise<void> {
    if (loadedYears.has(year))
      return;
    loadedYears.add(year);
    const data = await fetchHolidayYear(year);
    holidayData.value = { ...holidayData.value, ...data };
  }

  /** 设置提醒开关 */
  async function toggleRemind(): Promise<void> {
    remindEnabled.value = !remindEnabled.value;
    saveSettings();
    if (remindEnabled.value)
      void checkTodayHoliday();
  }

  async function initHolidayData(): Promise<void> {
    const y = new Date().getFullYear();
    const [cur, next] = await Promise.all([fetchHolidayYear(y), fetchHolidayYear(y + 1)]);
    holidayData.value = { ...cur, ...next };
    void ensureHolidayFor(viewYear.value);
  }

  onMounted(async () => {
    await initHolidayData();
    saveSettings();
    void checkTodayHoliday();
    remindTimer = setInterval(
      () => {
        void checkTodayHoliday();
      },
      30 * 60 * 1000,
    );
  });

  onUnmounted(() => {
    if (remindTimer)
      clearInterval(remindTimer);
  });

  return {
    holidayData,
    checkTodayHoliday,
    ensureHolidayFor,
    toggleRemind,
  };
}
