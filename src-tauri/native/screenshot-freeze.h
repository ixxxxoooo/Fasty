// @author ixxxxoooo
// 区域截图：先静帧冻结，再在静图上框选裁剪
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/// 区域冻结框选截图（阻塞至确认/取消）。
/// 成功返回 0，并将裁剪图写入 outputPath；out_* 为 Cocoa 全局点坐标。
/// 用户取消返回 1；失败返回 2（权限/捕获/写盘等）。
/// 可从后台线程调用：UI 会派发到主线程。
int fasty_freeze_area_capture(
    const char *outputPath,
    double *outX,
    double *outY,
    double *outW,
    double *outH
);

#ifdef __cplusplus
}
#endif
