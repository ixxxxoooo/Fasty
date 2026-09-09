// @author ixxxxoooo
/** Tauri WebviewWindow API Mock，供 Vitest 测试使用 */

export class WebviewWindow {
  label: string;

  constructor(label: string) {
    this.label = label;
  }

  static getByLabel = vi.fn((_label?: string) => Promise.resolve<WebviewWindow | null>(null));

  static getAll = vi.fn(() => Promise.resolve<WebviewWindow[]>([]));

  show = vi.fn(() => Promise.resolve());

  hide = vi.fn(() => Promise.resolve());

  setFocus = vi.fn(() => Promise.resolve());

  unminimize = vi.fn(() => Promise.resolve());

  close = vi.fn(() => Promise.resolve());

  destroy = vi.fn(() => Promise.resolve());
}

export function getCurrentWebviewWindow() {
  return new WebviewWindow('test');
}

export const getAllWebviewWindows = vi.fn(() => Promise.resolve<WebviewWindow[]>([]));
