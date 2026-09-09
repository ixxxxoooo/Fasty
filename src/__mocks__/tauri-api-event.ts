// @author ixxxxoooo
/** Tauri Event API Mock，供 Vitest 测试使用 */

export const listen = vi.fn(() => Promise.resolve(() => {}));

export const emit = vi.fn(() => Promise.resolve());

export const emitTo = vi.fn(() => Promise.resolve());
