// @author ixxxxoooo
// 截图遮罩：多屏静帧冻结 → 框选 / 窗口吸附 / 全屏 → 原地标注 → 合成导出。
// 交互对齐 jietu Overlay（inline 模式）：选区一定下来就进原地标注，确认后交付浮窗。
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

/// 捕获方式。
/// 0 = 区域（拖拽框选，可点窗口吸附）
/// 1 = 窗口（悬停高亮，单击即选）
/// 2 = 全屏（鼠标所在显示器整屏作为选区，直接进原地标注）
#define FASTY_CAPTURE_MODE_AREA 0
#define FASTY_CAPTURE_MODE_WINDOW 1
#define FASTY_CAPTURE_MODE_FULLSCREEN 2

/// 遮罩过程回调（主线程）。
///
/// - `action = "done"`：确认，`path` 为产物路径；
/// - `action = "cancelled"`：用户取消；
/// - `action = "failed"`：捕获 / 写盘失败；
/// - `action = "pin"`：工具栏「钉在桌面」，`path` 为成图路径；
/// - `action = "saved"`：工具栏「保存」另存完成，`path` 为另存路径。
typedef void (*FastyCaptureCallback)(const char *identifier, const char *action, const char *path);

/// 冻结遮罩 + 原地标注（阻塞直到确认 / 取消）。可从后台线程调用，内部派发主线程。
///
/// - `outputPath`：确认后写入 PNG 的路径；
/// - `mode`：见 `FASTY_CAPTURE_MODE_*`；
/// - `labelsJson`：标注工具栏文案（JSON 对象，可空；缺失键回退内置中文）；
/// - `identifier`：会话 id（可空）。非空时确认后会话留在内存里，
///   供浮窗卡片「回到原地编辑」复用；卡片关闭时必须 `fasty_capture_session_release`；
/// - `out_*`：成功时回填选区（Cocoa 全局点坐标）。
///
/// 返回 0 = 成功，1 = 用户取消，2 = 失败（权限 / 捕获 / 写盘）。
int fasty_capture_overlay(const char *outputPath,
                          int mode,
                          const char *identifier,
                          const char *labelsJson,
                          FastyCaptureCallback callback,
                          double *out_x,
                          double *out_y,
                          double *out_w,
                          double *out_h);

/// 重新进入某会话的原地编辑（异步，立即返回）。确认后产物覆盖原路径，
/// 并刷新截图浮窗预览、通知 Rust 侧同步历史与剪贴板。
int fasty_capture_session_edit(const char *identifier);

/// 释放会话（浮窗关闭 / 超时 / 钉图后）。
void fasty_capture_session_release(const char *identifier);

/// 释放全部会话（退出前清场）。
void fasty_capture_session_release_all(void);

/// 对磁盘上已有图片开原地标注（历史记录 / 钉图重编辑）。异步，立即返回。
///
/// - `inputPath`：源图路径；
/// - `outputPath`：产物路径（可与 inputPath 相同，即原地覆盖）；
/// - `identifier`：会话 id（用于回调关联）；
/// - `callback`：结果与「钉图 / 保存」动作回调（主线程，action 见上）。
///
/// 返回 0 = 已受理，2 = 参数或读图失败。
int fasty_capture_annotate_file(const char *inputPath,
                                const char *outputPath,
                                const char *identifier,
                                const char *labelsJson,
                                const double *anchorRect,
                                FastyCaptureCallback callback);

#ifdef __cplusplus
}
#endif
