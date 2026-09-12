// @author ixxxxoooo
// 截图 Quick Access 浮层 C ABI
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

typedef void (*FastyOverlayCallback)(const char *identifier, const char *action);

/// 在主线程显示左下角浮层；成功返回 0。owns rawImage。
int fasty_overlay_show(const char *json, void *rawImage, FastyOverlayCallback callback);

/// 关闭指定浮层（须主线程）
void fasty_overlay_close(const char *identifier);

/// 关闭全部浮层（须主线程）；静默关闭，不回调 closed，避免与新建浮层抢跑
void fasty_overlay_close_all(void);

/// 从路径加载 CGImage（调用方负责 fasty_overlay_release 或交给 show）
void *fasty_overlay_load(const char *path);
void fasty_overlay_release(void *image);

#ifdef __cplusplus
}
#endif
