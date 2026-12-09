// @author ixxxxoooo
import type { UseTranslatorHistoryOptions } from '../composables/useTranslatorHistory';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { useTranslatorHistory } from '../composables/useTranslatorHistory';

const db = vi.hoisted(() => ({
  get: vi.fn().mockResolvedValue(null),
  put: vi.fn().mockResolvedValue(undefined),
  remove: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/services/fasty-api', () => ({ createPluginDatabase: () => db }));

function setup() {
  const input = ref('');
  const result = ref('');
  const options: UseTranslatorHistoryOptions = {
    effectiveSource: computed(() => 'en'),
    effectiveTarget: computed(() => 'zh-CN'),
    t: (key: string) => (key === 'translator.failedPrefix' ? '翻译失败' : key),
    input,
    result,
  };
  return { ...useTranslatorHistory(options), input, result };
}

describe('useTranslatorHistory', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('忽略空文本与失败结果', () => {
    const h = setup();
    h.saveToHistory('', '结果', 'free');
    h.saveToHistory('hello', '', 'free');
    h.saveToHistory('hello', '翻译失败: 网络错误', 'free');
    expect(h.historyList.value).toHaveLength(0);
  });

  it('相同原文去重并置顶，最多保留 20 条', () => {
    const h = setup();
    for (let i = 0; i < 25; i++) h.saveToHistory(`src-${i}`, `res-${i}`, 'free');
    expect(h.historyList.value).toHaveLength(20);
    h.saveToHistory('src-10', 'new-res', 'ai');
    expect(h.historyList.value[0].sourceText).toBe('src-10');
    expect(h.historyList.value[0].resultText).toBe('new-res');
    expect(h.historyList.value.filter(i => i.sourceText === 'src-10')).toHaveLength(1);
  });

  it('保存后同时写入 localStorage 与数据库', () => {
    const h = setup();
    h.saveToHistory('hello', '你好', 'free');
    expect(localStorage.getItem('fasty_translation_history')).toContain('hello');
    expect(db.put).toHaveBeenCalledWith('translation_history', expect.stringContaining('你好'));
  });

  it('restoreHistory 回填输入输出并关闭抽屉；clearHistory 清空存储', () => {
    const h = setup();
    h.saveToHistory('hello', '你好', 'free');
    h.showHistoryDrawer.value = true;
    h.restoreHistory(h.historyList.value[0]);
    expect(h.input.value).toBe('hello');
    expect(h.result.value).toBe('你好');
    expect(h.showHistoryDrawer.value).toBe(false);
    h.clearHistory();
    expect(h.historyList.value).toHaveLength(0);
    expect(localStorage.getItem('fasty_translation_history')).toBeNull();
    expect(db.remove).toHaveBeenCalledWith('translation_history');
  });
});
