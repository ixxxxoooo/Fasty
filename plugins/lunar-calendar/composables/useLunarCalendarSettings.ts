// @author ixxxxoooo
// 农历日历展示设置持久化与设置面板交互

import { onUnmounted, ref, watch } from 'vue';

export function useLunarCalendarSettings(pluginData: Record<string, unknown>) {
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

  /** 切换设置面板 */
  function toggleSettings(): void {
    showSettings.value = !showSettings.value;
  }

  /** 点击面板外部时关闭设置浮层（排除设置按钮本身，避免与 toggle 冲突） */
  function onSettingsOutside(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.cal-settings, .cal-settings-btn'))
      return;
    showSettings.value = false;
  }

  /** 持久化设置项到 pluginData */
  function saveSettings(): void {
    if (!pluginData)
      return;
    pluginData.remindEnabled = remindEnabled.value;
    pluginData.weekStart = weekStart.value;
    pluginData.showLunar = showLunar.value;
    pluginData.showTerm = showTerm.value;
    pluginData.showFestival = showFestival.value;
    pluginData.weekendShade = weekendShade.value;
  }

  /** 恢复插件数据（含设置项与已拉取的节假日数据） */
  function restoreData(): void {
    if (!pluginData)
      return;
    if (typeof pluginData.remindEnabled === 'boolean')
      remindEnabled.value = pluginData.remindEnabled;
    if (pluginData.weekStart === 0 || pluginData.weekStart === 1)
      weekStart.value = pluginData.weekStart;
    if (typeof pluginData.showLunar === 'boolean')
      showLunar.value = pluginData.showLunar;
    if (typeof pluginData.showTerm === 'boolean')
      showTerm.value = pluginData.showTerm;
    if (typeof pluginData.showFestival === 'boolean')
      showFestival.value = pluginData.showFestival;
    if (typeof pluginData.weekendShade === 'boolean')
      weekendShade.value = pluginData.weekendShade;
  }

  /** 设置面板打开时监听点击外部关闭 */
  watch(showSettings, (open) => {
    if (open) {
      document.addEventListener('mousedown', onSettingsOutside);
    }
    else {
      document.removeEventListener('mousedown', onSettingsOutside);
    }
  });

  onUnmounted(() => {
    document.removeEventListener('mousedown', onSettingsOutside);
  });

  return {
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
  };
}
