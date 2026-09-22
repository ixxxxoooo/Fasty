// @author ixxxxoooo
// 剪贴板历史键盘快捷键测试

import type { ShortcutConfig } from '@/composables/useKeyboard';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import { useKeyboard } from '@/composables/useKeyboard';
import { useClipboardHistoryKeyboard } from '../composables/useClipboardHistoryKeyboard';

vi.mock('@/composables/useKeyboard', () => ({
  useKeyboard: vi.fn(),
}));

function setupKeyboardTest() {
  let registeredShortcuts: ShortcutConfig[] = [];
  const selectedIndex = ref(0);
  const displayEntries = computed(() => [
    {
      id: 1,
      content: 'a',
      content_type: 'text' as const,
      source_app: null,
      is_pinned: false,
      is_favorited: false,
      created_at: '',
    },
    {
      id: 2,
      content: 'b',
      content_type: 'text' as const,
      source_app: null,
      is_pinned: false,
      is_favorited: false,
      created_at: '',
    },
  ]);
  const selectedEntry = computed(() => displayEntries.value[selectedIndex.value] ?? null);
  const showSettingsPanel = ref(false);
  const searchQuery = ref('');
  const switchCategoryNext = vi.fn();
  const switchCategoryPrev = vi.fn();
  const pasteAndFill = vi.fn();
  const deleteEntry = vi.fn();
  const toggleFavorite = vi.fn();

  vi.mocked(useKeyboard).mockImplementation((shortcuts: ShortcutConfig[]) => {
    registeredShortcuts = shortcuts;
  });

  useClipboardHistoryKeyboard({
    selectedIndex,
    displayEntries,
    selectedEntry,
    showSettingsPanel,
    searchQuery,
    switchCategoryNext,
    switchCategoryPrev,
    pasteAndFill,
    deleteEntry,
    toggleFavorite,
  });

  const findShortcut = (key: string) => registeredShortcuts.find(s => s.key.toLowerCase() === key.toLowerCase());

  return {
    selectedIndex,
    showSettingsPanel,
    searchQuery,
    switchCategoryNext,
    switchCategoryPrev,
    findShortcut,
  };
}

describe('useClipboardHistoryKeyboard 左右键切换分类', () => {
  let ctx: ReturnType<typeof setupKeyboardTest>;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupKeyboardTest();
  });

  it('正确注册左右箭头键且 fireInInput 为 true', () => {
    expect(ctx.findShortcut('ArrowLeft')?.fireInInput).toBe(true);
    expect(ctx.findShortcut('ArrowRight')?.fireInInput).toBe(true);
  });

  it('按下 ArrowLeft / ArrowRight 调用对应分类切换', () => {
    ctx.findShortcut('ArrowLeft')?.handler({} as KeyboardEvent);
    expect(ctx.switchCategoryPrev).toHaveBeenCalledTimes(1);

    ctx.findShortcut('ArrowRight')?.handler({} as KeyboardEvent);
    expect(ctx.switchCategoryNext).toHaveBeenCalledTimes(1);
  });

  it('设置面板打开时跳过左右键切换', () => {
    const left = ctx.findShortcut('ArrowLeft');
    ctx.showSettingsPanel.value = true;
    expect(left?.skipWhen?.()).toBe(true);

    ctx.showSettingsPanel.value = false;
    expect(left?.skipWhen?.()).toBe(false);
  });

  it('输入框聚焦且有搜索词时跳过切换以保留光标移动', () => {
    const left = ctx.findShortcut('ArrowLeft');
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    ctx.searchQuery.value = 'hello';
    expect(left?.skipWhen?.()).toBe(true);

    ctx.searchQuery.value = '';
    expect(left?.skipWhen?.()).toBe(false);

    document.body.removeChild(input);
  });

  it('焦点不在输入框时即使有搜索词也允许切分类', () => {
    const left = ctx.findShortcut('ArrowLeft');
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    btn.focus();

    ctx.searchQuery.value = 'hello';
    expect(left?.skipWhen?.()).toBe(false);

    document.body.removeChild(btn);
  });
});

describe('useClipboardHistoryKeyboard 上下键导航', () => {
  let ctx: ReturnType<typeof setupKeyboardTest>;

  beforeEach(() => {
    vi.clearAllMocks();
    ctx = setupKeyboardTest();
  });

  it('上下箭头键正确移动选中索引且边界安全', () => {
    const down = ctx.findShortcut('ArrowDown');
    const up = ctx.findShortcut('ArrowUp');

    down?.handler({} as KeyboardEvent);
    expect(ctx.selectedIndex.value).toBe(1);

    down?.handler({} as KeyboardEvent);
    expect(ctx.selectedIndex.value).toBe(1);

    up?.handler({} as KeyboardEvent);
    expect(ctx.selectedIndex.value).toBe(0);

    up?.handler({} as KeyboardEvent);
    expect(ctx.selectedIndex.value).toBe(0);
  });
});
