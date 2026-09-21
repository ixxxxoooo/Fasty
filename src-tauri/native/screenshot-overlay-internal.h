// @author ixxxxoooo
// 截图遮罩内部契约：会话模型 + 屏幕静帧 + 遮罩 UI 入口（仅在原生实现内部共享）。
#pragma once

#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#import "screenshot-annotate.h"
#import "screenshot-freeze.h"

#pragma mark - 可吸附窗口

/// 可吸附窗口：CG 全局坐标（原点主屏左上，y 向下），保持 z-order 顺序。
@interface FastyWindowHit : NSObject
@property(nonatomic, assign) CGWindowID windowID;
@property(nonatomic, assign) CGRect cgFrame;
@property(nonatomic, copy) NSString *ownerName;
@property(nonatomic, copy) NSString *title;
- (NSString *)displayName;
@end

/// 枚举屏幕上可吸附窗口（z-order 保序）。
NSArray<FastyWindowHit *> *FastyEnumerateWindows(pid_t excludedPID);
/// CG 全局 → Cocoa 全局。
NSRect FastyRectCGToCocoa(CGRect rect, CGFloat primaryHeight);
/// 命中给定位置最靠前的窗口。
FastyWindowHit *FastyFrontmostWindow(NSPoint cocoaGlobal,
                                     NSArray<FastyWindowHit *> *windows,
                                     CGFloat primaryHeight);

#pragma mark - 会话

/// 一个显示器（或一块已有图片）的静帧：像素图 + 它在屏幕上的位置（Cocoa 全局点）。
@interface FastyCaptureScreen : NSObject
@property(nonatomic, assign) CGDirectDisplayID displayID;
@property(nonatomic, strong) NSScreen *screen;
@property(nonatomic, assign) NSRect frame;
/// 冻结帧；+1 由本对象持有并在 dealloc 释放。
@property(nonatomic, assign) CGImageRef image;
- (CGSize)pixelSize;
- (CGFloat)scale;
@end

/// 一次截图 / 原地编辑会话：静帧 + 选区 + 标注 + 产物路径。
@interface FastyCaptureSession : NSObject
@property(nonatomic, copy) NSString *identifier;
@property(nonatomic, strong) NSMutableArray<FastyCaptureScreen *> *screens;
@property(nonatomic, strong) NSMutableArray<FastyAnnotation *> *annotations;
@property(nonatomic, strong) NSMutableArray<NSArray *> *undoStack;
@property(nonatomic, strong) NSMutableArray<NSArray *> *redoStack;
/// 当前选区（Cocoa 全局点，规范化）。
@property(nonatomic, assign) NSRect selection;
/// 选区所在屏在 `screens` 中的下标（-1 表示还没有选区）。
@property(nonatomic, assign) NSInteger selectionScreen;
@property(nonatomic, copy) NSString *outputPath;
/// 是否允许「裁剪」工具（已有图片才有意义）。
@property(nonatomic, assign) BOOL allowsCrop;
/// 是否为「已有图片」的编辑（浮窗卡片 / 历史记录 / 钉图回来）。
@property(nonatomic, assign) BOOL restored;
/// 是否只允许窗口吸附（窗口截图）。
@property(nonatomic, assign) BOOL windowOnly;
/// 是否压暗静帧以外的桌面（已有图片编辑时不压暗，只覆盖图片本身）。
@property(nonatomic, assign) BOOL dimsBackdrop;
@property(nonatomic, assign) NSInteger nextCounter;
/// 结果 / 动作回调（主线程），由拉起遮罩的调用方提供。
@property(nonatomic, assign) FastyCaptureCallback callback;
/// 选区所在屏。
- (FastyCaptureScreen *)selectionScreenEntry;
/// 选区底图（选区裁剪结果）；+1，调用方释放。
- (CGImageRef)baseImage;
/// 选区点尺寸。
- (NSSize)selectionPointSize;
@end

/// 会话登记表（浮窗卡片重进编辑时按 id 取回）。
FastyCaptureSession *FastyCaptureSessionGet(NSString *identifier);
void FastyCaptureSessionRegister(FastyCaptureSession *session);
void FastyCaptureSessionRemove(NSString *identifier);
void FastyCaptureSessionRemoveAll(void);

#pragma mark - 图与几何

/// 读磁盘图片；+1，调用方释放。
CGImageRef FastyReadImageAtPath(NSString *path);
/// 写 PNG。
BOOL FastyWriteCGImagePNG(CGImageRef image, NSString *path);
/// 把点尺寸的图片居中适配到屏幕（留出边距）；返回 Cocoa 全局 frame。
NSRect FastyFitRectOnScreen(NSSize pointSize, NSScreen *screen);
/// 鼠标所在显示器（无则主屏）。
NSScreen *FastyScreenUnderMouse(void);

/// 合成当前标注（不落盘）；返回新图 +1（失败 NULL）。
CGImageRef FastyComposeSessionImage(FastyCaptureSession *session);
/// 合成并写入会话产物路径；返回新图 +1（失败 NULL）。
CGImageRef FastyComposeAndWriteSession(FastyCaptureSession *session);
/// 交付后把会话收缩成「一张成图」，供浮窗卡片再进编辑。
void FastyShrinkSessionToImage(FastyCaptureSession *session, CGImageRef image);
/// 会话是否还有可交付内容。
BOOL FastySessionHasContent(FastyCaptureSession *session);

#pragma mark - 遮罩 UI

/// 原地标注画布：选区绘制 / 手柄 / 标注工具 / 文字输入。
@class FastyCaptureCanvasView;

/// 拉起遮罩（阻塞直到确认 / 取消）。`startAnnotating` 为真时选区一定下来就进原地标注。
/// 返回 0 = 确认，1 = 取消，2 = 失败。
int FastyRunCaptureOverlay(FastyCaptureSession *session, BOOL startAnnotating);

/// 会话编辑确认后刷新浮窗预览（截图浮窗模块实现）。
void FastyNotifyOverlayUpdated(NSString *identifier);
/// 会话编辑取消后恢复浮窗（计时 / 键盘 / 点击都还回来）。
void FastyNotifyOverlayResumed(NSString *identifier);
