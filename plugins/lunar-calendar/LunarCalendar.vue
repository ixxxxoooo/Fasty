<!-- @author ixxxxoooo -->
<!-- 日历插件 — 公历/农历/节气/法定节假日展示，支持假期提醒与展示设置 -->
<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, inject, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { SolarDay } from 'tyme4ts';
import {
  ChevronLeft, ChevronRight, CalendarDays, Settings2, X,
} from 'lucide-vue-next';
import { fasty } from '@/services/fasty-api';
import {
  buildMonthGrid,
  findNextHoliday,
  isOffDay,
  getHolidayName,
  type DayCellData,
  type HolidayDataMap,
} from './lunarUtils';
import { fetchHolidayYear } from './holidayApi';

const { t, tm } = useI18n();

/**
 * 插件数据共享容器 — PluginView 提供 reactive 对象
 * 持久化字段见 restoreData / saveSettings
 */
const pluginData = inject<Record<string, any>>('pluginData', {});

/** 当前显示的年月 */
const viewYear = ref(new Date().getFullYear());
const viewMonth = ref(new Date().getMonth() + 1);
/** 选中的日期（yyyy-m-d 字符串） */
const selectedKey = ref('');

// ── 设置项 ──
/** 是否开启假期提醒 */
const remindEnabled = ref(true);
/** 周起始日：0=周日，1=周一 */
const weekStart = ref<0 | 1>(0);
/** 是否显示农历 */
const showLunar = ref(true);
/** 是否显示节气 */
const showTerm = ref(true);
/** 是否显示节日 */
const showFestival = ref(true);
/** 是否区分周末（周末单独底色） */
const weekendShade = ref(true);
/** 是否显示设置面板 */
const showSettings = ref(false);
/** 设置面板根元素引用（用于点击外部关闭） */
const settingsRef = ref<HTMLElement | null>(null);

/** 今天的年月日 */
const today = new Date();

/** 公共 API 拉取的法定节假日数据（按日期索引） */
const holidayData = ref<HolidayDataMap>({});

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
  buildMonthGrid(viewYear.value, viewMonth.value, today, holidayData.value),
);

/** 选中日期单元格 */
const selectedCell = computed<DayCellData | null>(() => {
  const cell = grid.value.find((c) => cKey(c) === selectedKey.value);
  return cell ?? null;
});

/** 下一个假期倒计时 */
const nextHoliday = computed(() => findNextHoliday(today, holidayData.value));

/** 单元格 key */
function cKey(c: DayCellData): string {
  return `${c.year}-${c.month}-${c.day}`;
}

/** 判断该格是否为周末列（依周起始日计算列索引） */
function isWeekendCell(c: DayCellData): boolean {
  const solar = SolarDay.fromYmd(c.year, c.month, c.day);
  const idx = solar.getWeek().getIndex();
  if (weekStart.value === 1) {
    // 周一开头：index 0=周日 → 周末列 index 0(周日) 与 6(周六)
    return idx === 0 || idx === 6;
  }
  return idx === 0 || idx === 6;
}

/** 选中某一天 */
function selectCell(c: DayCellData) {
  selectedKey.value = cKey(c);
}

/** 上一个月 */
function prevMonth() {
  if (viewMonth.value === 1) {
    viewMonth.value = 12;
    viewYear.value -= 1;
  } else {
    viewMonth.value -= 1;
  }
}

/** 下一个月 */
function nextMonth() {
  if (viewMonth.value === 12) {
    viewMonth.value = 1;
    viewYear.value += 1;
  } else {
    viewMonth.value += 1;
  }
}

/** 回到今天 */
function backToday() {
  viewYear.value = today.getFullYear();
  viewMonth.value = today.getMonth() + 1;
  selectedKey.value = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
}

/** 设置提醒开关 */
async function toggleRemind() {
  remindEnabled.value = !remindEnabled.value;
  saveSettings();
  // 开启时立即检查一次
  if (remindEnabled.value) void checkTodayHoliday();
}

/** 切换设置面板 */
function toggleSettings() {
  showSettings.value = !showSettings.value;
}

/** 点击面板外部时关闭设置浮层（排除设置按钮本身，避免与 toggle 冲突） */
function onSettingsOutside(event: MouseEvent) {
  const target = event.target as HTMLElement;
  if (target.closest('.cal-settings, .cal-settings-btn')) return;
  showSettings.value = false;
}

/** 格式化月份标题（如 2026年9月） */
const monthTitle = computed(() => {
  const d = SolarDay.fromYmd(viewYear.value, viewMonth.value, 1);
  const lunarMonth = d.getLunarDay().getLunarMonth();
  return `${viewYear.value}年${viewMonth.value}月 · ${lunarMonth.getName()}`;
});

/** 提醒检查定时器 */
let remindTimer: ReturnType<typeof setInterval> | null = null;
/** 已提醒过的日期 key（防止重复通知） */
const remindedKeys = new Set<string>();

/**
 * 检查今天/明天是否有假期，若有则发送系统通知
 */
async function checkTodayHoliday() {
  if (!remindEnabled.value) return;
  const now = new Date();
  const key = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  if (remindedKeys.has(key)) return;

  const todaySolar = SolarDay.fromYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
  if (isOffDay(todaySolar, holidayData.value)) {
    const name = getHolidayName(todaySolar, holidayData.value) || '假日';
    try {
      await fasty.showNotificationWithId(
        t('calendar.todayIsHoliday'),
        name,
        `lunar-holiday-${key}`,
      );
      remindedKeys.add(key);
    } catch {
      // 忽略通知错误
    }
  }
}

/** 持久化设置项到 pluginData */
function saveSettings() {
  if (!pluginData) return;
  pluginData.remindEnabled = remindEnabled.value;
  pluginData.weekStart = weekStart.value;
  pluginData.showLunar = showLunar.value;
  pluginData.showTerm = showTerm.value;
  pluginData.showFestival = showFestival.value;
  pluginData.weekendShade = weekendShade.value;
}

/** 恢复插件数据（含设置项与已拉取的节假日数据） */
function restoreData() {
  if (!pluginData) return;
  if (typeof pluginData.remindEnabled === 'boolean') remindEnabled.value = pluginData.remindEnabled;
  if (pluginData.weekStart === 0 || pluginData.weekStart === 1) weekStart.value = pluginData.weekStart;
  if (typeof pluginData.showLunar === 'boolean') showLunar.value = pluginData.showLunar;
  if (typeof pluginData.showTerm === 'boolean') showTerm.value = pluginData.showTerm;
  if (typeof pluginData.showFestival === 'boolean') showFestival.value = pluginData.showFestival;
  if (typeof pluginData.weekendShade === 'boolean') weekendShade.value = pluginData.weekendShade;
}

onMounted(async () => {
  restoreData();
  backToday();

  // 拉取当年与次年的法定节假日数据（覆盖跨年倒计时）
  const y = new Date().getFullYear();
  const [cur, next] = await Promise.all([
    fetchHolidayYear(y),
    fetchHolidayYear(y + 1),
  ]);
  holidayData.value = { ...cur, ...next };
  // 若当前查看的是其他年份，再按需拉取
  void ensureHolidayFor(viewYear.value);
  saveSettings();

  void checkTodayHoliday();
  // 每 30 分钟检查一次假期提醒
  remindTimer = setInterval(() => {
    void checkTodayHoliday();
  }, 30 * 60 * 1000);
});

onUnmounted(() => {
  if (remindTimer) clearInterval(remindTimer);
  document.removeEventListener('mousedown', onSettingsOutside);
});

/** 当前查看年份的法定节假日是否已拉取 */
const loadedYears = new Set<number>();

/**
 * 确保某一年份的节假日数据已加载
 * @param year 公历年
 */
async function ensureHolidayFor(year: number) {
  if (loadedYears.has(year)) return;
  loadedYears.add(year);
  const data = await fetchHolidayYear(year);
  holidayData.value = { ...holidayData.value, ...data };
}

/** 设置面板打开时监听点击外部关闭 */
watch(showSettings, (open) => {
  if (open) {
    document.addEventListener('mousedown', onSettingsOutside);
  } else {
    document.removeEventListener('mousedown', onSettingsOutside);
  }
});
</script>

<template>
  <div class="lunar-calendar">
    <!-- 头部：年月切换 + 设置 -->
    <div class="cal-header">
      <button class="cal-nav-btn" :title="$t('calendar.prevMonth')" @click="prevMonth">
        <ChevronLeft :size="14" />
      </button>
      <div class="cal-title">
        <span class="cal-title-main">{{ monthTitle }}</span>
        <button class="cal-today-btn" @click="backToday">{{ $t('calendar.today') }}</button>
      </div>
      <div class="cal-header-actions">
        <button
          class="cal-nav-btn cal-settings-btn"
          :class="{ active: showSettings }"
          :title="$t('calendar.settings')"
          @click="toggleSettings"
        >
          <Settings2 :size="13" />
        </button>
        <button class="cal-nav-btn" :title="$t('calendar.nextMonth')" @click="nextMonth">
          <ChevronRight :size="14" />
        </button>
      </div>
    </div>

    <!-- 设置面板（浮层，不挤压日历） -->
    <div v-if="showSettings" ref="settingsRef" class="cal-settings" @mousedown.stop>
      <div class="cal-settings-title">
        <span>{{ $t('calendar.settings') }}</span>
        <button class="cal-settings-close" @click="showSettings = false"><X :size="12" /></button>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.weekStart') }}</span>
        <div class="cal-seg">
          <button :class="['cal-seg-btn', { active: weekStart === 0 }]" @click="weekStart = 0; saveSettings()">{{ $t('calendar.sunday') }}</button>
          <button :class="['cal-seg-btn', { active: weekStart === 1 }]" @click="weekStart = 1; saveSettings()">{{ $t('calendar.monday') }}</button>
        </div>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.weekendShade') }}</span>
        <label class="cal-toggle">
          <input type="checkbox" :checked="weekendShade" @change="weekendShade = !weekendShade; saveSettings()" />
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showLunar') }}</span>
        <label class="cal-toggle">
          <input type="checkbox" :checked="showLunar" @change="showLunar = !showLunar; saveSettings()" />
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showTerm') }}</span>
        <label class="cal-toggle">
          <input type="checkbox" :checked="showTerm" @change="showTerm = !showTerm; saveSettings()" />
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.showFestival') }}</span>
        <label class="cal-toggle">
          <input type="checkbox" :checked="showFestival" @change="showFestival = !showFestival; saveSettings()" />
          <span class="cal-toggle-slider" />
        </label>
      </div>

      <div class="cal-setting-row">
        <span class="cal-setting-label">{{ $t('calendar.remindEnabled') }}</span>
        <label class="cal-toggle remind-toggle">
          <input type="checkbox" :checked="remindEnabled" @change="toggleRemind" />
          <span class="cal-toggle-slider" />
        </label>
      </div>
      <div class="cal-settings-hint">{{ $t('calendar.remindHint') }}</div>
    </div>

    <!-- 假期倒计时 -->
    <div v-if="nextHoliday" class="cal-next-holiday">
      <CalendarDays :size="12" class="cal-next-icon" />
      <span class="cal-next-name">
        {{ $t('calendar.nextHoliday') }}: {{ nextHoliday.name }}
      </span>
      <span class="cal-next-days">
        {{ nextHoliday.remainingDays === 0
          ? $t('calendar.todayIsHoliday')
          : $t('calendar.daysRemaining', { n: nextHoliday.remainingDays }) }}
        · {{ $t('calendar.holidayDays', { n: nextHoliday.totalDays }) }}
      </span>
    </div>

    <!-- 星期表头 -->
    <div class="cal-week">
      <div
        v-for="(wd, i) in weekHead"
        :key="i"
        class="cal-week-cell"
        :class="{ 'cal-weekend': weekendShade && (i === 0 || i === 6) }"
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
          'cal-cell--weekend': weekendShade && isWeekendCell(cell),
          'cal-cell--holiday': !!cell.holiday && !cell.isWorkday,
          'cal-cell--workday': cell.isWorkday,
        }"
        @click="selectCell(cell)"
      >
        <span class="cal-cell-day">{{ cell.day }}</span>
        <span v-if="cell.holiday && !cell.isWorkday" class="cal-cell-tag holiday">{{ cell.holiday }}</span>
        <span v-else-if="showFestival && cell.festival && !cell.isWorkday" class="cal-cell-tag festival">{{ cell.festival }}</span>
        <span v-else-if="cell.isWorkday" class="cal-cell-tag workday">班</span>
        <span v-else-if="showTerm && cell.term" class="cal-cell-tag term">{{ cell.term }}</span>
        <span v-else-if="showLunar" class="cal-cell-lunar">{{ cell.isLeap ? $t('calendar.leapMonth') : '' }}{{ cell.lunarDay }}</span>
      </button>
    </div>

    <!-- 选中日期详情 -->
    <div v-if="selectedCell" class="cal-detail">
      <div class="cal-detail-head">
        <div class="cal-detail-date">
          {{ selectedCell.year }}年{{ selectedCell.month }}月{{ selectedCell.day }}日
          <span class="cal-detail-lunar">
            {{ selectedCell.ganzhi }}年 · {{ selectedCell.zodiac }}
          </span>
        </div>
        <div class="cal-detail-badges">
          <span v-if="selectedCell.holiday" class="cal-badge holiday">{{ selectedCell.holiday }}</span>
          <span v-else-if="selectedCell.festival" class="cal-badge festival">{{ selectedCell.festival }}</span>
          <span v-if="selectedCell.term" class="cal-badge term">{{ selectedCell.term }}</span>
          <span v-if="selectedCell.isWorkday" class="cal-badge workday">{{ $t('calendar.workday') }}</span>
        </div>
      </div>
      <div class="cal-detail-lunar-info">
        <span>{{ $t('calendar.lunar') }}: {{ selectedCell.isLeap ? $t('calendar.leapMonth') : '' }}{{ selectedCell.lunarMonth }} {{ selectedCell.lunarDay }}</span>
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
.lunar-calendar {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px 14px;
  gap: 10px;
  overflow: hidden;
}

/* ─── 头部 ─── */
.cal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cal-nav-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
  cursor: pointer;
}
.cal-nav-btn:hover {
  background: var(--color-bg-tertiary);
}
.cal-nav-btn.active {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.cal-header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.cal-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.cal-title-main {
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: -0.01em;
}
.cal-today-btn {
  padding: 2px 8px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background: var(--color-bg-secondary);
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.cal-today-btn:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

/* ─── 设置面板（浮层覆盖在日历上，不挤压布局） ─── */
.cal-settings {
  position: absolute;
  top: 40px;
  left: 12px;
  right: 12px;
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-primary);
  border: 1px solid var(--color-border);
  box-shadow: var(--shadow-md);
  font-size: 11px;
}
.cal-settings-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
  color: var(--color-text-primary);
}
.cal-settings-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text-tertiary);
  cursor: pointer;
}
.cal-settings-close:hover {
  background: var(--color-bg-tertiary);
  color: var(--color-text-primary);
}
.cal-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cal-setting-label { color: var(--color-text-secondary); }
.cal-seg {
  display: flex;
  gap: 2px;
  padding: 2px;
  border-radius: 6px;
  background: var(--color-bg-tertiary);
}
.cal-seg-btn {
  padding: 2px 10px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 10px;
  cursor: pointer;
}
.cal-seg-btn.active {
  background: var(--color-bg-primary);
  color: var(--color-text-primary);
  font-weight: 500;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}
.cal-settings-hint { font-size: 9px; color: var(--color-text-tertiary); }

/* ─── 假期倒计时 ─── */
.cal-next-holiday {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-bg-primary));
  font-size: 11px;
}
.cal-next-icon { color: var(--color-accent); flex-shrink: 0; }
.cal-next-name { color: var(--color-text-primary); font-weight: 500; }
.cal-next-days { margin-left: auto; color: var(--color-accent); font-variant-numeric: tabular-nums; }

/* ─── 星期表头 ─── */
.cal-week {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}
.cal-week-cell {
  text-align: center;
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-tertiary);
  padding: 4px 0;
}
.cal-week-cell.cal-weekend { color: var(--color-accent); }

/* ─── 日期网格 ─── */
.cal-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
  flex: 1;
  min-height: 0;
}
.cal-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 1px;
  padding: 3px 0 2px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  cursor: pointer;
  min-height: 0;
  transition: background 0.1s;
}
.cal-cell:hover { background: var(--color-bg-tertiary); }
.cal-cell--out { opacity: 0.35; }
/* 周末：柔和底色 + 数字灰调，与工作日区分 */
.cal-cell--weekend {
  background: color-mix(in srgb, var(--color-text-tertiary) 6%, transparent);
}
.cal-cell--weekend .cal-cell-day {
  color: var(--color-text-tertiary);
}
.cal-cell--today .cal-cell-day {
  color: #fff;
  background: var(--color-accent);
  border-radius: 50%;
}
.cal-cell--selected {
  outline: 1.5px solid var(--color-accent);
  outline-offset: -1px;
  background: color-mix(in srgb, var(--color-accent) 8%, transparent);
}
.cal-cell--holiday .cal-cell-day { color: var(--color-error); font-weight: 600; }
.cal-cell--workday .cal-cell-day { color: var(--color-warning); font-weight: 600; }
.cal-cell--weekend.cal-cell--today .cal-cell-day { color: #fff; }

.cal-cell-day {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-primary);
}
.cal-cell-lunar {
  font-size: 11px;
  color: var(--color-text-tertiary);
  line-height: 1.15;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cal-cell-tag {
  font-size: 10px;
  line-height: 1.1;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 1px 3px;
  border-radius: 3px;
}
.cal-cell-tag.holiday { color: var(--color-error); font-weight: 600; }
.cal-cell-tag.festival { color: var(--color-error); }
.cal-cell-tag.term { color: var(--color-accent); }
.cal-cell-tag.workday { color: var(--color-warning); font-weight: 600; }

/* ─── 详情 ─── */
.cal-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--color-bg-secondary);
  font-size: 12px;
  flex-shrink: 0;
}
.cal-detail--empty {
  align-items: center;
  justify-content: center;
  color: var(--color-text-tertiary);
  padding: 10px;
}
.cal-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.cal-detail-date { font-size: 14px; font-weight: 600; color: var(--color-text-primary); }
.cal-detail-lunar { font-size: 12px; font-weight: 400; color: var(--color-text-tertiary); margin-left: 6px; }
.cal-detail-badges { display: flex; gap: 4px; }
.cal-badge {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-bg-primary);
  color: var(--color-text-secondary);
}
.cal-badge.holiday { color: var(--color-error); }
.cal-badge.festival { color: var(--color-error); }
.cal-badge.term { color: var(--color-accent); }
.cal-badge.workday { color: var(--color-warning); }
.cal-detail-lunar-info { color: var(--color-text-secondary); }

.cal-yjh { display: flex; flex-direction: column; gap: 3px; }
.cal-yjh-row { display: flex; align-items: flex-start; gap: 6px; }
.cal-yjh-label { flex-shrink: 0; font-size: 11px; font-weight: 600; }
.cal-yjh-label.good { color: #34c759; }
.cal-yjh-label.bad { color: var(--color-error); }
.cal-yjh-value { color: var(--color-text-secondary); }

/* ─── 提醒开关 ─── */
.cal-remind {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 4px;
  flex-shrink: 0;
}
.cal-remind-info {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--color-text-primary);
}
.cal-remind-icon { color: var(--color-accent); }
.cal-remind-hint { font-size: 9px; color: var(--color-text-tertiary); }

.cal-toggle {
  position: relative;
  display: inline-block;
  width: 36px;
  height: 20px;
  flex-shrink: 0;
  cursor: pointer;
}
.cal-toggle input { opacity: 0; width: 0; height: 0; }
.cal-toggle-slider {
  position: absolute;
  inset: 0;
  border-radius: 10px;
  background: var(--color-bg-tertiary);
  transition: background 0.15s;
}
.cal-toggle-slider::before {
  content: '';
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  transition: transform 0.15s;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
}
.cal-toggle input:checked + .cal-toggle-slider {
  background: var(--color-accent);
}
.cal-toggle input:checked + .cal-toggle-slider::before {
  transform: translateX(16px);
}
</style>