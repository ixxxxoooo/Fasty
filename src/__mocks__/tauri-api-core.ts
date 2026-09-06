// @author ixxxxoooo
/** Tauri API Mock，供 Vitest 测试使用 */

export const invoke = vi.fn();

export const core = { invoke };
