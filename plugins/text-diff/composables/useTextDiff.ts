// @author ixxxxoooo
// 文本对比插件 — 状态、对比/编辑模式切换与操作（编辑器见 useDiffEditors）

import { computed, inject, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCopyFeedback } from '@/composables/useCopyFeedback';
import { buildSideRows, formatDiffText, summarizeRows } from '../diffAlign';
import { useDiffEditors } from './useDiffEditors';

/** 视图模式：左右对比 / 编辑文本 */
export type DiffMode = 'compare' | 'edit';

/** 语言下拉可选项（与 getLanguageExtension 的键一致） */
const LANGUAGE_KEYS = [
  'text',
  'json',
  'javascript',
  'html',
  'css',
  'xml',
  'markdown',
  'python',
  'java',
  'sql',
  'rust',
  'cpp',
] as const;

/** 文本对比业务逻辑 */
export function useTextDiff() {
  const pluginData = inject<Record<string, string>>('pluginData', {});
  const { t } = useI18n();
  const { copiedField, copyText } = useCopyFeedback();
  const copied = computed(() => copiedField.value === 'diff');

  const leftText = ref(pluginData.leftText ?? '');
  const rightText = ref(pluginData.rightText ?? '');
  const language = ref('text');
  // 已有内容时直接进入对比视图；空白时先让用户输入
  const mode = ref<DiffMode>(leftText.value || rightText.value ? 'compare' : 'edit');

  const { leftRef, rightRef, isDark, mountEditors, destroyEditors, syncToEditor } = useDiffEditors({
    leftText,
    rightText,
    language,
  });

  const languages = computed(() => LANGUAGE_KEYS.map(value => ({ value, label: t(`textDiff.languages.${value}`) })));

  // 仅在对比模式计算对齐行，编辑时不做 LCS
  const rows = computed(() => (mode.value === 'compare' ? buildSideRows(leftText.value, rightText.value) : []));
  const stats = computed(() => summarizeRows(rows.value));
  const hasContent = computed(() => leftText.value !== '' || rightText.value !== '');
  const identical = computed(() => hasContent.value && stats.value.added === 0 && stats.value.removed === 0);

  watch([leftText, rightText, mode], () => {
    pluginData.leftText = leftText.value;
    pluginData.rightText = rightText.value;
    pluginData.mode = mode.value;
  });

  function swapTexts(): void {
    [leftText.value, rightText.value] = [rightText.value, leftText.value];
    syncToEditor('left', leftText.value);
    syncToEditor('right', rightText.value);
  }

  function handleClear(): void {
    leftText.value = '';
    rightText.value = '';
    syncToEditor('left', '');
    syncToEditor('right', '');
  }

  /** 复制统一 Diff 文本（始终基于最新文本计算，不依赖当前模式） */
  function copyDiffResult(): void {
    copyText(formatDiffText(buildSideRows(leftText.value, rightText.value)), 'diff');
  }

  function setMode(next: DiffMode): void {
    mode.value = next;
  }

  // 切到编辑模式后容器才出现；离开编辑模式时销毁编辑器释放资源
  watch(mode, async (value) => {
    if (value === 'edit') {
      await nextTick();
      mountEditors();
    }
    else {
      destroyEditors();
    }
  });

  watch([language, isDark], () => {
    if (mode.value === 'edit')
      mountEditors();
  });

  onMounted(() => {
    if (mode.value === 'edit')
      mountEditors();
  });

  return {
    language,
    mode,
    copied,
    leftRef,
    rightRef,
    languages,
    rows,
    stats,
    hasContent,
    identical,
    setMode,
    swapTexts,
    copyDiffResult,
    handleClear,
  };
}
