// @author ixxxxoooo
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  inspectContextMenu,
  isMenuVisible,
  closeContextMenu,
} from '../useAppContextMenu';

describe('useAppContextMenu', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    closeContextMenu();
    vi.restoreAllMocks();
  });

  it('普通 UI 元素右键应返回 null（保持静默，不弹默认右键菜单）', () => {
    const div = document.createElement('div');
    div.className = 'header-bar';
    div.textContent = 'Settings Title';
    document.body.appendChild(div);

    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 100,
      clientY: 100,
    });
    Object.defineProperty(event, 'target', { value: div });

    const items = inspectContextMenu(event);
    expect(items).toBeNull();
  });

  it('可编辑输入框有选区时应提供剪切、复制、粘贴与全选', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'hello fasty';
    document.body.appendChild(input);

    input.selectionStart = 0;
    input.selectionEnd = 5; // 选中 'hello'

    const event = new MouseEvent('contextmenu', { bubbles: true });
    Object.defineProperty(event, 'target', { value: input });

    const items = inspectContextMenu(event);
    expect(items).not.toBeNull();
    const ids = items!.map((item) => item.id).filter(Boolean);
    expect(ids).toContain('cut');
    expect(ids).toContain('copy');
    expect(ids).toContain('paste');
    expect(ids).toContain('selectAll');
  });

  it('可编辑输入框无选区时应提供粘贴与全选', () => {
    const input = document.createElement('input');
    input.type = 'text';
    input.value = 'hello';
    document.body.appendChild(input);

    input.selectionStart = 5;
    input.selectionEnd = 5; // 无选区

    const event = new MouseEvent('contextmenu', { bubbles: true });
    Object.defineProperty(event, 'target', { value: input });

    const items = inspectContextMenu(event);
    expect(items).not.toBeNull();
    const ids = items!.map((item) => item.id).filter(Boolean);
    expect(ids).not.toContain('cut');
    expect(ids).not.toContain('copy');
    expect(ids).toContain('paste');
    expect(ids).toContain('selectAll');
  });

  it('超链接应提供打开链接与复制链接地址', () => {
    const link = document.createElement('a');
    link.href = 'https://github.com/ixxxxoooo/Fasty';
    link.textContent = 'Fasty Repo';
    document.body.appendChild(link);

    const event = new MouseEvent('contextmenu', { bubbles: true });
    Object.defineProperty(event, 'target', { value: link });

    const items = inspectContextMenu(event);
    expect(items).not.toBeNull();
    const ids = items!.map((item) => item.id).filter(Boolean);
    expect(ids).toContain('openLink');
    expect(ids).toContain('copyLink');
  });

  it('代码/JSON/日志等数据区域应提供复制与全选', () => {
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = 'SELECT * FROM users WHERE id = 1;';
    pre.appendChild(code);
    document.body.appendChild(pre);

    const event = new MouseEvent('contextmenu', { bubbles: true });
    Object.defineProperty(event, 'target', { value: code });

    const items = inspectContextMenu(event);
    expect(items).not.toBeNull();
    const ids = items!.map((item) => item.id).filter(Boolean);
    expect(ids).toContain('copy');
    expect(ids).toContain('selectAll');
  });

  it('关闭上下文菜单时应重置状态', () => {
    isMenuVisible.value = true;
    closeContextMenu();
    expect(isMenuVisible.value).toBe(false);
  });
});
