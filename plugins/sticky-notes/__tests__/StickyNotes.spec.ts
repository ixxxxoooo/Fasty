// @author ixxxxoooo
import { flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { renderMarkdown } from '@/composables/useMarkdown';
import { mountWithI18n } from '@/utils/testUtils';
import { mergeNotePools, normalizeQueryParam, resolveStickyNotesQuery } from '../composables/useStickyNotesData';
import { buildNoteInlineStyle } from '../composables/useStickyNotesTheme';
import { DEFAULT_SETTINGS, getColorTheme, getNextRandomColor, NOTE_COLORS } from '../constants';
import StickyNotes from '../StickyNotes.vue';

vi.mock('@/services/fasty-api', () => ({
  createPluginDatabase: () => ({ get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined) }),
  fasty: {
    clipboard: { write: vi.fn().mockResolvedValue(true) },
    db: {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn().mockResolvedValue(true),
    },
  },
}));

describe('stickyNotes 便签核心逻辑与组件测试', () => {
  it('色彩库配置完整，应包含 8 种高颜值马卡龙主题色', () => {
    expect(NOTE_COLORS.length).toBe(8);
    const ids = NOTE_COLORS.map(c => c.id);
    expect(ids).toContain('yellow');
    expect(ids).toContain('green');
    expect(ids).toContain('rose');
    expect(ids).toContain('blue');
    expect(ids).toContain('purple');
    expect(ids).toContain('orange');
    expect(ids).toContain('gray');
    expect(ids).toContain('night');

    for (const color of NOTE_COLORS) {
      expect(color.bgLight).toMatch(/^#[0-9A-F]{6}$/i);
      expect(color.bgDark).toMatch(/^#[0-9A-F]{6}$/i);
      expect(color.textLight).toMatch(/^#[0-9A-F]{6}$/i);
      expect(color.textDark).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it('默认每次新建便签的颜色都不一样 (getNextRandomColor 轮换算法)', () => {
    for (const currentColor of NOTE_COLORS) {
      for (let i = 0; i < 10; i++) {
        const nextColor = getNextRandomColor(currentColor.id);
        expect(nextColor).not.toBe(currentColor.id);
        expect(NOTE_COLORS.map(c => c.id)).toContain(nextColor);
      }
    }
  });

  it('normalizeQueryParam 应兼容 string / string[] / 空值', () => {
    expect(normalizeQueryParam('green')).toBe('green');
    expect(normalizeQueryParam(['rose', 'blue'])).toBe('rose');
    expect(normalizeQueryParam('')).toBeUndefined();
    expect(normalizeQueryParam(null)).toBeUndefined();
    expect(normalizeQueryParam(undefined)).toBeUndefined();
    expect(normalizeQueryParam([null, 'purple'])).toBe('purple');
  });

  it('resolveStickyNotesQuery 应合并 route 与 hash，避免仅有 noteId 时丢掉 blank/color', () => {
    const originalHash = window.location.hash;
    window.location.hash = '#/plugin/sticky-notes?noteId=note-abc&color=green&blank=1&manage=1';

    expect(resolveStickyNotesQuery(null)).toEqual({
      blank: '1',
      noteId: 'note-abc',
      color: 'green',
    });

    // route 残缺（只有 noteId）时，必须从 hash 补全 blank/color
    expect(
      resolveStickyNotesQuery({
        query: { noteId: 'note-from-route' },
      }),
    ).toEqual({
      blank: '1',
      noteId: 'note-from-route',
      color: 'green',
    });

    expect(
      resolveStickyNotesQuery({
        query: { noteId: 'note-full', color: 'blue', blank: '1' },
      }),
    ).toEqual({
      blank: '1',
      noteId: 'note-full',
      color: 'blue',
    });

    window.location.hash = originalHash;
  });

  it('mergeNotePools 应按 updatedAt 合并，local 新色不被陈旧 pluginData 覆盖', () => {
    const stale = {
      'note-1': {
        id: 'note-1',
        content: 'old',
        colorId: 'yellow',
        createdAt: 1,
        updatedAt: 10,
      },
    };
    const fresh = {
      'note-1': {
        id: 'note-1',
        content: '',
        colorId: 'green',
        createdAt: 1,
        updatedAt: 20,
      },
      'note-2': {
        id: 'note-2',
        content: '',
        colorId: 'rose',
        createdAt: 2,
        updatedAt: 2,
      },
    };
    const merged = mergeNotePools(stale, fresh);
    expect(merged['note-1'].colorId).toBe('green');
    expect(merged['note-2'].colorId).toBe('rose');
  });

  it('buildNoteInlineStyle 必须直接写入 backgroundColor，避免透明毛玻璃同色', () => {
    const light = buildNoteInlineStyle(
      { id: 'n1', content: '', colorId: 'green', createdAt: 1, updatedAt: 1 },
      100,
      false,
    );
    expect(light.backgroundColor).toBe('#DFF3E4');
    expect(light.color).toBe('#1C3E27');

    const dark = buildNoteInlineStyle(
      { id: 'n1', content: '', colorId: 'green', createdAt: 1, updatedAt: 1 },
      100,
      true,
    );
    expect(dark.backgroundColor).toBe('#15291C');

    const rose = buildNoteInlineStyle(
      { id: 'n2', content: '', colorId: 'rose', createdAt: 1, updatedAt: 1 },
      100,
      false,
    );
    expect(rose.backgroundColor).not.toBe(light.backgroundColor);
  });

  it('getColorTheme 应能正确返回对应的颜色主题或回退到经典黄', () => {
    const green = getColorTheme('green');
    expect(green.id).toBe('green');
    expect(green.bgLight).toBe('#DFF3E4');

    const fallback = getColorTheme('non-existent');
    expect(fallback.id).toBe('yellow');
  });

  it('便签默认设置项应正确初始化，默认置顶与分离开启，标题栏默认自动隐藏', () => {
    expect(DEFAULT_SETTINGS.defaultAlwaysOnTop).toBe(true);
    expect(DEFAULT_SETTINGS.defaultAutoDetach).toBe(true);
    expect(DEFAULT_SETTINGS.autoHideHeader).toBe(true);
    expect(DEFAULT_SETTINGS.fontSize).toBe('md');
    expect(DEFAULT_SETTINGS.opacity).toBe(100);
  });

  it('markdown 即时预览渲染测试', () => {
    const markdown = '# 便签清单\n- 任务 1\n- 任务 2\n**重要事项**';
    const html = renderMarkdown(markdown);
    expect(html).toContain('<h1>便签清单</h1>');
    expect(html).toContain('<li>任务 1</li>');
    expect(html).toContain('<strong>重要事项</strong>');
  });

  it('组件挂载与交互测试：Typora 风格富文本、上层悬浮控制栏', async () => {
    const wrapper = mountWithI18n(StickyNotes, {
      global: {
        provide: {
          'pluginData': {},
          'Symbol(route location)': { query: {} },
        },
      },
    });
    await flushPromises();

    // 验证组件存在与悬浮条
    expect(wrapper.exists()).toBe(true);
    expect(wrapper.find('.sticky-floating-bar').exists()).toBe(true);

    // 验证容器写入了实色 backgroundColor（不能依赖易失效的 CSS 变量）
    const containerStyle = wrapper.find('.sticky-container').attributes('style') || '';
    expect(containerStyle).toMatch(/background-color:\s*rgb|#/i);

    // 验证 TipTap 编辑器容器存在，无需预览/编辑切换
    expect(wrapper.find('.tiptap-wrapper').exists()).toBe(true);
    expect(wrapper.find('.sticky-body').exists()).toBe(true);

    // 验证悬浮控制条按钮
    // 验证悬浮控制条按钮（新建、历史、换色、置顶、设置等）
    const buttons = wrapper.findAll('.floating-btn');
    expect(buttons.length).toBeGreaterThanOrEqual(4);

    // 验证点击历史便签按钮打开抽屉
    const historyBtn = buttons.find(
      b => b.attributes('title')?.includes('便签列表') || b.attributes('title')?.includes('Note History'),
    );
    expect(historyBtn).toBeDefined();
    await historyBtn?.trigger('click');
    await flushPromises();

    // 抽屉应存在且包含标题与搜索输入框
    const drawer = wrapper.find('.history-drawer');
    expect(drawer.exists()).toBe(true);
    expect(drawer.find('.history-search-input').exists()).toBe(true);
    expect(drawer.find('.history-list').exists()).toBe(true);

    // 验证历史便签列表项删除按钮
    const deleteItemBtn = drawer.find('.item-action-btn.danger');
    if (deleteItemBtn.exists()) {
      await deleteItemBtn.trigger('click');
      await flushPromises();
    }

    wrapper.unmount();
  });

  it('设置菜单中应已移除复制与删除便签按钮，保持极简', async () => {
    const wrapper = mountWithI18n(StickyNotes, {
      global: {
        provide: {
          'pluginData': {},
          'Symbol(route location)': { query: {} },
        },
      },
    });
    await flushPromises();

    // 点击设置按钮展开设置浮层
    const settingsBtn = wrapper
      .findAll('.floating-btn')
      .find(b => b.attributes('title')?.includes('设置') || b.attributes('title')?.includes('Settings'));
    expect(settingsBtn).toBeDefined();
    await settingsBtn?.trigger('click');
    await flushPromises();

    // 验证设置浮层存在，但不存在 settings-action-bar 及复制/删除按钮
    const settingsPopover = wrapper.find('.settings-popover');
    expect(settingsPopover.exists()).toBe(true);
    expect(settingsPopover.find('.settings-action-bar').exists()).toBe(false);
    expect(settingsPopover.text()).not.toContain('复制便签');
    expect(settingsPopover.text()).not.toContain('删除当前便签');

    wrapper.unmount();
  });

  it('点击便签空白区域触发 mousedown 时应阻止默认行为以守护输入焦点', async () => {
    const wrapper = mountWithI18n(StickyNotes, {
      global: {
        provide: {
          'pluginData': {},
          'Symbol(route location)': { query: {} },
        },
      },
    });
    await flushPromises();

    const container = wrapper.find('.sticky-container');
    expect(container.exists()).toBe(true);

    // 模拟在正文空白处点击 mousedown
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    container.element.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();

    // 模拟在窗口拖拽区域（如 floating-drag-area）按下鼠标，绝对不阻止默认行为，防止拖拽漂移
    const dragArea = wrapper.find('.floating-drag-area');
    expect(dragArea.exists()).toBe(true);
    const dragEvent = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    const dragPreventSpy = vi.spyOn(dragEvent, 'preventDefault');
    dragArea.element.dispatchEvent(dragEvent);
    expect(dragPreventSpy).not.toHaveBeenCalled();

    wrapper.unmount();
  });
});
