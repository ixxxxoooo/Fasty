// @author ixxxxoooo
/** Tauri Window API Mock，供 Vitest 测试使用 */

export function getCurrentWindow() {
  return {
    hide: vi.fn(),
    show: vi.fn(),
    close: vi.fn(),
  };
}
