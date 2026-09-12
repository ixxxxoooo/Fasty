// @author ixxxxoooo
// 强制键盘：列出 / 查询 / 切换 macOS 输入源（C ABI）
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/// 返回已启用键盘输入源的 JSON 数组字符串（malloc，调用方 fasty_force_keyboard_free）
/// 形如 [{"id":"com.apple.keylayout.ABC","name":"ABC"}, ...]；内部保证主线程执行 TIS
char *fasty_list_keyboard_sources(void);

/// 返回当前键盘输入源 ID（malloc，调用方 fasty_force_keyboard_free）；失败返回 NULL
/// 内部保证主线程执行 TIS（避免后台线程 SIGTRAP）
char *fasty_current_keyboard_source_id(void);

/// 按输入源 ID 切换；成功返回 0，失败返回非 0（内部保证主线程执行）
int fasty_select_keyboard_source(const char *source_id);

/// 延迟 delay_ms 后在主线程再切换一次（应对 WebView 获焦晚于 show）
void fasty_force_keyboard_apply_after_ms(const char *source_id, int delay_ms);

/// 释放本模块分配的 C 字符串
void fasty_force_keyboard_free(char *s);

#ifdef __cplusplus
}
#endif
