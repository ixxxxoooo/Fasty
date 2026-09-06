// @author ixxxxoooo
/** Tauri WebviewWindow API Mock，供 Vitest 测试使用 */

export class WebviewWindow {
  label: string;

  constructor(label: string) {
    this.label = label;
  }

  static getByLabel = vi.fn(() => Promise.resolve(null));

  show = vi.fn(() => Promise.resolve());

  hide = vi.fn(() => Promise.resolve());

  setFocus = vi.fn(() => Promise.resolve());
}

export function getCurrentWebviewWindow() {
  return new WebviewWindow('test');
}