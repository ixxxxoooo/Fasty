// @author ixxxxoooo
// 原生截图覆盖层 — 阶段一：冻结画面框选；阶段二：原位编辑标注（Snipaste 风格）
// 全程 AppKit 主线程，不经过 WebView/IPC。
#import <AppKit/AppKit.h>

// 工具类型（对齐 Snipaste 标注工具集）
typedef NS_ENUM(NSInteger, FastyTool) {
    FastyToolNone = 0,
    FastyToolRect,
    FastyToolCircle,
    FastyToolArrow,
    FastyToolLine,
    FastyToolPen,
    FastyToolText,
    FastyToolHighlight,
    FastyToolMosaic,
};

// 回调：action 0=取消/关闭；1=确认框选（进入编辑态，不关窗）；2=钉住（path 为导出图路径）
typedef void (*FastyOverlayCallback)(int action, const char *path);

@interface FastyCaptureOverlayPanel : NSPanel
@end

// 标注形状（由编辑视图管理）
@interface FastyShape : NSObject
@property NSInteger kind;            // FastyTool
@property NSRect rect;               // 相对选区图顶左（物理像素）
@property NSColor *color;
@property CGFloat lineWidth;
@property BOOL filled;
@property CGFloat fillAlpha;
@property CGFloat highlightAlpha;
@property NSString *text;            // 文字内容
@property NSMutableArray<NSValue *> *points; // 画笔折线（物理像素）
@end

@class FastyScreenshotEditorView;

// 阶段一：全屏框选视图
@interface FastyCaptureOverlayView : NSView
@property void *cgImage;
@property int originX;
@property int originY;
@property double scale;
@property NSRect screenFrame; // 目标显示器 AppKit 逻辑坐标（含 origin，bottom-left）
@property NSArray<NSDictionary *> *frames;
@property NSString *mode;
@property FastyOverlayCallback callback;
- (void)setupWithImage:(CGImageRef)image;
- (void)enterEditMode;
- (void)cancel;
@end

// 阶段二：原位编辑视图（选区内容 + 标注 + 工具栏）
@interface FastyScreenshotEditorView : NSView <NSTextFieldDelegate>
@property double scale;
@property FastyTool tool;
@property NSColor *color;
@property CGFloat lineWidth;
@property NSMutableArray<FastyShape *> *shapes;
@property NSMutableArray<FastyShape *> *undoStack;
@property NSMutableArray<FastyShape *> *redoStack;
@property FastyOverlayCallback callback;
- (instancetype)initWithRegion:(NSRect)region image:(void *)cgImage
                       originX:(int)ox originY:(int)oy scale:(double)sf
                      callback:(FastyOverlayCallback)cb;
- (CGImageRef)exportImage;
- (void)copyImage;
- (void)saveImage;
- (void)pinImage;
- (void)closeView;
@end

extern int fasty_overlay_show(
    void *cgImage,
    int originX,
    int originY,
    double scale,
    const char *framesJson,
    const char *mode,
    FastyOverlayCallback callback);