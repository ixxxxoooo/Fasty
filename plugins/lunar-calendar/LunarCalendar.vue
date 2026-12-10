<!-- @author ixxxxoooo -->
<!-- 日历插件 — 公历/农历/节气/法定节假日展示，支持假期提醒与展示设置 -->
<script setup lang="ts">
import type { DayCellData } from './lunarUtils';
import { CalendarDays, ChevronLeft, ChevronRight, Settings2, X } from 'lucide-vue-next';
import { SolarDay } from 'tyme4ts';
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLunarCalendarHoliday } from './composables/useLunarCalendarHoliday';
import { useLunarCalendarSettings } from './composables/useLunarCalendarSettings';
import { buildMonthGrid, findNextHoliday } from './lunarUtils';

const { tm, t } = useI18n();

/**
 * 插件数据共享容器 — PluginView 提供 reactive 对象
 * 持久化字段见 restoreData / saveSettings
 */
const pluginData = inject<Record<string, unknown>>('pluginData', {});

/** 当前显示的年月 */
const viewYear = ref(new Date().getFullYear());
const viewMonth = ref(new Date().getMonth() + 1);
/** 选中的日期（yyyy-m-d 字符串） */
const selectedKey = ref('');

const {
  remindEnabled,
  weekStart,
  showLunar,
  showTerm,
  showFestival,
  weekendShade,
  showSettings,
  settingsRef,
  toggleSettings,
  saveSettings,
  restoreData,
} = useLunarCalendarSettings(pluginData);

const { holidayData, toggleRemind } = useLunarCalendarHoliday({
  remindEnabled,
  viewYear,
  viewMonth,
  saveSettings,
});

/** 今天的年月日 */
const today = new Date();

/** 星期表头（跟随周起始日与 i18n） */
const weekHead = computed<string[]>(() => {
  const wd = tm('calendar.weekDays') as unknown;
  const base = Array.isArray(wd) ? (wd as string[]) : ['日', '一', '二', '三', '四', '五', '六'];
  if (weekStart.value === 1) {
    return [...base.slice(1), base[0]];
  }
  return base;
});

/** 当前月份的日历网格 */
const grid = computed<DayCellData[]>(() =>
  buildMonthGrid(viewYear.value, viewMonth.value, today, holidayData.value, weekStart.value),
);

/** 选中日期单元格 */
const selectedCell = computed<DayCellData | null>(() => {
  const cell = grid.value.find(c => cKey(c) === selectedKey.value);
  return cell ?? null;
});

/** 下一个假期倒计时 */
const nextHoliday = computed(() => findNextHoliday(today, holidayData.value));

/** 单元格 key */
function cKey(c: DayCellData): string {
  return `${c.year}-${c.month}-${c.day}`;
}

/** 表头第 i 列是否为周末（周日=0、周六=6，随周起始日换算） */
function isWeekendColumn(i: number): boolean {
  const weekday = (i + weekStart.value) % 7;
  return weekday === 0 || weekday === 6;
}

/** 选中某一天 */
function selectCell(c: DayCellData): void {
  selectedKey.value = cKey(c);
}

/** 上一个月 */
function prevMonth(): void {
  if (viewMonth.value === 1) {
    viewMonth.value = 12;
    viewYear.value -= 1;
  }
  else {
    viewMonth.value -= 1;
  }
}

/** 下一个月 */
function nextMonth(): void {
  if (viewMonth.value === 12) {
    viewMonth.value = 1;
    viewYear.value += 1;
  }
  else {
    viewMonth.value += 1;
  }
}

/** 回到今天 */
function backToday(): void {
  viewYear.value = today.getFullYear();
  viewMonth.value = today.getMonth() + 1;
  selectedKey.value = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
}

/** 格式化月份标题（如 2026年9月） */
const monthTitle = computed(() => {
  const d = SolarDay.fromYmd(viewYear.value, viewMonth.value, 1);
  const lunarMonth = d.getLunarDay().getLunarMonth();
  return t('calendar.monthTitle', {
    year: viewYear.value,
    month: viewMonth.value,
    lunar: lunarMonth.getName(),
  });
});

/** 键盘 ←/→ 切换月份（输入控件内不响应） */
function onKeydown(e: KeyboardEvent): void {
  const target = e.target;
  if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]'))
    return;
  if (e.key === 'ArrowLeft')
    prevMonth();
  else if (e.key === 'ArrowRight')
    nextMonth();
}

onMounted(() => {
  restoreData();
  backToday();
  document.addEventListener('keydown', onKeydown);
});

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <div class="lunar-calendar">
    <!-- 头部：标题（左） | 上月 今天 下月 + 设置（右） -->
    <div class="cal-header">
      <div class="cal-title">
        <span class="cal-title-main">{{ monthTitle }}</span>
      </div>
      <div class="cal-header-actions">
        <button class="cal-nav-btn cal-nav-prev" :title="$t('calendar.prevMonth')" @click="prevMonth">
          <ChevronLeft :size="14" />
        </button>
        <button class="cal-today-btn" @click="backToday">
          {{ $t('calendar.today') }}
        </button>
        <button class="cal-nav-btn cal-nav-next" :title="$t('calendar.nextMonth')" @click="nextMonth">
          <ChevronRight :size="14" />
        </button>
        <button
          class="cal-nav-btn cal-settings-btn"
          :class="{ active: showSettings }"
          :title="$t('calendar.settings')"
          @click="toggleSettings"
        >
          <Settings2 :size="13" />
        </button>
      </div>
    </div>

    <!-- 设置面板（浮层，不挤压日历） -->
    <div v-if="showSettings" ref="settingsRef" class="cal-settings" @mousedown.stop>
      <div class="cal-settings-title">
        <span>{{ $t('calendar.settings') }}</span>
        <button class="cal-settings-close" @click="showSettings = false">
          <X :size="12" />
        </button>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.weekStart') }}</span>
        <div class="cal-seg">
          <button
            class="cal-seg-btn"
            :class="[{ active: weekStart === 0 }]"
            @click="
              weekStart = 0;
              saveSettings();
            "
          >
            {{ $t('calendar.sunday') }}
          </button>
          <button
            class="cal-seg-btn"
            :class="[{ active: weekStart === 1 }]"
            @click="
              weekStart = 1;
              saveSettings();
            "
          >
            {{ $t('calendar.monday') }}
          </button>
        </div>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.weekendShade') }}</span>
        <label class="cal-toggle">
          <input
            type="checkbox"
            :checked="weekendShade"
            @change="
              weekendShade = !weekendShade;
              saveSettings();
            "
          >
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showLunar') }}</span>
        <label class="cal-toggle">
          <input
            type="checkbox"
            :checked="showLunar"
            @change="
              showLunar = !showLunar;
              saveSettings();
            "
          >
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showTerm') }}</span>
        <label class="cal-toggle">
          <input
            type="checkbox"
            :checked="showTerm"
            @change="
              showTerm = !showTerm;
              saveSettings();
            "
          >
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showFestival') }}</span>
        <label class="cal-toggle">
          <input
            type="checkbox"
            :checked="showFestival"
            @change="
              showFestival = !showFestival;
              saveSettings();
            "
          >
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.remindEnabled') }}</span>
        <label class="cal-toggle remind-toggle">
          <input type="checkbox" :checked="remindEnabled" @change="toggleRemind">
          <span class="cal-toggle-slider" />
        </label>
      </div>
      <div class="cal-settings-hint">
        {{ $t('calendar.remindHint') }}
      </div>
    </div>

    <!-- 假期倒计时 -->
    <div v-if="nextHoliday" class="cal-next-holiday">
      <CalendarDays :size="12" class="cal-next-icon" />
      <span class="cal-next-name"> {{ $t('calendar.nextHoliday') }}: {{ nextHoliday.name }} </span>
      <span class="cal-next-days">
        {{
          nextHoliday.remainingDays === 0
            ? $t('calendar.todayIsHoliday')
            : $t('calendar.daysRemaining', { n: nextHoliday.remainingDays })
        }}
        · {{ $t('calendar.holidayDays', { n: nextHoliday.totalDays }) }}
      </span>
    </div>

    <!-- 星期表头 -->
    <div class="cal-week">
      <div
        v-for="(wd, i) in weekHead"
        :key="wd"
        class="cal-week-cell"
        :class="{ 'cal-weekend': weekendShade && isWeekendColumn(i) }"
      >
        {{ wd }}
      </div>
    </div>

    <!-- 日期网格 -->
    <div class="cal-grid">
      <button
        v-for="cell in grid"
        :key="cKey(cell)"
        class="cal-cell"
        :class="{
          'cal-cell--out': !cell.inMonth,
          'cal-cell--today': cell.isToday,
          'cal-cell--selected': selectedKey === cKey(cell),
          'cal-cell--weekend': weekendShade && cell.isWeekend,
          'cal-cell--holiday': !!cell.holiday && !cell.isWorkday,
          'cal-cell--workday': cell.isWorkday,
        }"
        @click="selectCell(cell)"
      >
        <span class="cal-cell-day">{{ cell.day }}</span>
        <span v-if="cell.holiday && !cell.isWorkday" class="cal-cell-tag holiday">{{ cell.holiday }}</span>
        <span v-else-if="showFestival && cell.festival && !cell.isWorkday" class="cal-cell-tag festival">{{
          cell.festival
        }}</span>
        <span v-else-if="cell.isWorkday" class="cal-cell-tag workday">{{ $t('calendar.workdayShort') }}</span>
        <span v-else-if="showTerm && cell.term" class="cal-cell-tag term">{{ cell.term }}</span>
        <span v-else-if="showLunar" class="cal-cell-lunar">{{ cell.isLeap ? $t('calendar.leapMonth') : '' }}{{ cell.lunarDay }}</span>
      </button>
    </div>

    <!-- 选中日期详情 -->
    <div v-if="selectedCell" class="cal-detail">
      <div class="cal-detail-head">
        <div class="cal-detail-date">
          {{
            $t('calendar.dateFull', {
              year: selectedCell.year,
              month: selectedCell.month,
              day: selectedCell.day,
            })
          }}
          <span class="cal-detail-lunar"> {{ selectedCell.ganzhi }}年 · {{ selectedCell.zodiac }} </span>
        </div>
        <div class="cal-detail-badges">
          <span v-if="selectedCell.holiday" class="cal-badge holiday">{{ selectedCell.holiday }}</span>
          <span v-else-if="selectedCell.festival" class="cal-badge festival">{{ selectedCell.festival }}</span>
          <span v-if="selectedCell.term" class="cal-badge term">{{ selectedCell.term }}</span>
          <span v-if="selectedCell.isWorkday" class="cal-badge workday">{{ $t('calendar.workday') }}</span>
        </div>
      </div>
      <div class="cal-detail-lunar-info">
        <span>{{ $t('calendar.lunar') }}: {{ selectedCell.isLeap ? $t('calendar.leapMonth') : ''
        }}{{ selectedCell.lunarMonth }} {{ selectedCell.lunarDay }}</span>
      </div>
      <div v-if="selectedCell.recommends.length || selectedCell.avoids.length" class="cal-yjh">
        <div class="cal-yjh-row">
          <span class="cal-yjh-label good">{{ $t('calendar.recommends') }}</span>
          <span class="cal-yjh-value">{{ selectedCell.recommends.slice(0, 6).join('、') }}</span>
        </div>
        <div class="cal-yjh-row">
          <span class="cal-yjh-label bad">{{ $t('calendar.avoids') }}</span>
          <span class="cal-yjh-value">{{ selectedCell.avoids.slice(0, 6).join('、') }}</span>
        </div>
      </div>
    </div>
    <div v-else class="cal-detail cal-detail--empty">
      <span>{{ $t('calendar.emptyDetail') }}</span>
    </div>
  </div>
</template>

<style scoped>
@import './LunarCalendar.css';
</style>
