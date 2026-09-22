// @author ixxxxoooo
// 原地标注：标注数据模型 + 离屏渲染器 + 悬浮工具栏（对齐 jietu Overlay/Annotation）。
#pragma once

#ifdef __cplusplus
extern "C" {
#endif

#include <stddef.h>
#include <stdint.h>

/// 标注结果回调：outcome 0=已确认（新图写入 outPath 2）1=取消 2=失败。
typedef void (*FastyAnnotDoneCallback)(int outcome, const char *outPath);

#ifdef __cplusplus
}
#endif

#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>

#pragma mark - 工具

typedef NS_ENUM(NSInteger, FastyAnnotTool) {
    /// 无工具：可移动 / 缩放选区，不绘制。
    FastyAnnotToolNone = 0,
    FastyAnnotToolRectangle,
    FastyAnnotToolEllipse,
    FastyAnnotToolArrow,
    FastyAnnotToolLine,
    /// 自由画笔。
    FastyAnnotToolPen,
    /// 荧光笔：半透明粗笔迹。
    FastyAnnotToolHighlight,
    /// 聚光灯：选区外整体压暗。
    FastyAnnotToolSpotlight,
    /// 马赛克。
    FastyAnnotToolPixelate,
    /// 高斯模糊（盒式近似）。
    FastyAnnotToolBlur,
    FastyAnnotToolText,
    /// 计数气泡：递增序号圆点。
    FastyAnnotToolCounter,
    /// 橡皮：擦掉笔迹 / 标注，露出底图。
    FastyAnnotToolEraser,
    /// 截后再裁：拖一个框，确认后把底图裁掉。
    FastyAnnotToolCrop,
};

typedef NS_ENUM(NSInteger, FastyShapeFill) {
    FastyShapeFillNone = 0,
    FastyShapeFillTranslucent,
    FastyShapeFillSolid,
};

typedef NS_ENUM(NSInteger, FastyArrowStyle) {
    /// 实心三角箭头（默认）。
    FastyArrowStyleTapered = 0,
    /// 细线箭头。
    FastyArrowStyleLine,
};

#pragma mark - 控制手柄

typedef NS_ENUM(NSInteger, FastyAnnotHandle) {
    FastyAnnotHandleNone = 0,
    FastyAnnotHandleTopLeft = 1,
    FastyAnnotHandleTop,
    FastyAnnotHandleTopRight,
    FastyAnnotHandleRight,
    FastyAnnotHandleBottomRight,
    FastyAnnotHandleBottom,
    FastyAnnotHandleBottomLeft,
    FastyAnnotHandleLeft,
    FastyAnnotHandleStart,
    FastyAnnotHandleEnd,
};

#pragma mark - 标注对象

/// 一条标注。坐标一律为「底图点位坐标」：原点在底图左下角，单位为点。
@interface FastyAnnotation : NSObject
@property(nonatomic, assign) FastyAnnotTool tool;
/// 矩形类工具（矩形 / 椭圆 / 聚光灯 / 马赛克 / 模糊 / 裁剪）的矩形。
@property(nonatomic, assign) NSRect rect;
/// 线 / 箭头起止点。
@property(nonatomic, assign) NSPoint start;
@property(nonatomic, assign) NSPoint end;
/// 画笔 / 荧光笔 / 橡皮的点列。
@property(nonatomic, copy) NSArray<NSValue *> *points;
/// 文本内容（FastyAnnotToolText）。
@property(nonatomic, copy) NSString *text;
@property(nonatomic, assign) CGFloat fontSize;
/// 计数气泡序号。
@property(nonatomic, assign) NSInteger counterValue;
/// 档位参数：马赛克块边长 / 模糊半径 / 橡皮半径（点）。
@property(nonatomic, assign) CGFloat aux;
@property(nonatomic, strong) NSColor *color;
@property(nonatomic, assign) CGFloat lineWidth;
@property(nonatomic, assign) FastyShapeFill fill;
@property(nonatomic, assign) FastyArrowStyle arrowStyle;
/// 矩形是否圆角。
@property(nonatomic, assign) BOOL roundedCorner;
/// 文字是否描边（深色底上更清楚）。
@property(nonatomic, assign) BOOL textStroke;
/// 草稿是否已成形（避免单击闪一下零尺寸图形）。
- (BOOL)isMeaningful;
/// 拷一份（撤销栈用）。
- (FastyAnnotation *)copyAnnotation;
/// 获取未旋转的包围盒（底图坐标系）。
- (NSRect)bounds;
/// 命中测试（tolerance 为点选容差，单位为点）。
- (BOOL)containsPoint:(NSPoint)p tolerance:(CGFloat)tolerance;
/// 返回当前标注支持的控制手柄字典：@{ @(FastyAnnotHandle): [NSValue valueWithPoint:point] }
- (NSDictionary<NSNumber *, NSValue *> *)handles;
/// 平移标注。
- (void)translateByDelta:(NSPoint)delta;
/// 拖动手柄调整尺寸或端点。
- (void)resizeWithHandle:(FastyAnnotHandle)handle toPoint:(NSPoint)point lockAspect:(BOOL)lockAspect;
@end

#pragma mark - 工具样式

/// 当前工具样式（色槽 / 粗细 / 二级选项）。全局共享，跨截图记忆。
@interface FastyAnnotStyle : NSObject
@property(nonatomic, assign) FastyAnnotTool tool;
@property(nonatomic, strong) NSColor *color;
@property(nonatomic, assign) CGFloat lineWidth;
/// 荧光笔独立色槽与笔尖粗细（默认黄）：和画笔 / 箭头互不干扰。
@property(nonatomic, strong) NSColor *highlightColor;
@property(nonatomic, assign) CGFloat highlightLineWidth;
@property(nonatomic, assign) CGFloat fontSize;
@property(nonatomic, assign) CGFloat eraserSize;
@property(nonatomic, assign) CGFloat mosaicBlock;
@property(nonatomic, assign) CGFloat blurRadius;
@property(nonatomic, assign) FastyShapeFill fill;
@property(nonatomic, assign) FastyArrowStyle arrowStyle;
@property(nonatomic, assign) BOOL rectRounded;
@property(nonatomic, assign) BOOL textStroke;
+ (instancetype)shared;
/// 该工具没有独立粗细时用画笔粗细兜底。
- (CGFloat)lineWidthForTool:(FastyAnnotTool)tool;
/// 当前工具该用哪个色槽（荧光笔走自己的槽）。
- (NSColor *)activeColor;
/// 写入当前工具的色槽。
- (void)setActiveColor:(NSColor *)color;
@end

#pragma mark - 渲染

/// 把标注烘焙到底图上。
///
/// - `base`：底图（选区裁剪结果），其像素宽高即 `pixelSize` 的等比来源；
/// - `pointSize`：底图的点尺寸，标注坐标以它为准；
/// - `pixelSize`：输出像素尺寸（预览时可传更小值以省算力）；
/// - `drawsBase`：NO 时输出透明底标注层（供预览叠在冻结画面上）。
CGImageRef FastyAnnotRender(CGImageRef base,
                            NSArray<FastyAnnotation *> *annotations,
                            CGSize pointSize,
                            CGSize pixelSize,
                            BOOL drawsBase);

/// 按块大小做马赛克（块边长为像素）。
CGImageRef FastyAnnotMosaicImage(CGImageRef source, CGFloat blockPixels);
/// 盒式模糊近似高斯（半径单位像素）。
CGImageRef FastyAnnotBlurImage(CGImageRef source, CGFloat radiusPixels);

#pragma mark - 文案

/// 注入工具栏文案（键见 Rust 侧 `annotate_labels`）。缺失键回退到内置中文。
void FastySetAnnotLabels(NSDictionary<NSString *, NSString *> *labels);
/// 取一条工具栏文案；没有注入时用 fallback。
NSString *FastyAnnotLabel(NSString *key, NSString *fallback);

#pragma mark - 工具栏

/// 原地标注悬浮工具栏（一个主栏 + 一个二级选项栏，同属一条无边框面板）。
@interface FastyInlineToolbar : NSObject

/// 是否显示「裁剪」：只有从浮窗卡片 / 钉图 / 历史记录恢复的已有图片才给。
@property(nonatomic, assign) BOOL allowsCrop;
/// 用户切工具。
@property(nonatomic, copy) void (^onToolChange)(FastyAnnotTool tool);
/// 二级选项变化（粗细 / 颜色 / 填充等），画布据此重绘预览。
@property(nonatomic, copy) void (^onStyleChange)(void);
@property(nonatomic, copy) void (^onUndo)(void);
@property(nonatomic, copy) void (^onRedo)(void);
@property(nonatomic, copy) void (^onSave)(void);
@property(nonatomic, copy) void (^onPin)(void);
@property(nonatomic, copy) void (^onCancel)(void);
@property(nonatomic, copy) void (^onConfirm)(void);
/// 裁剪框已拖好，点「完成裁剪」。
@property(nonatomic, copy) void (^onCropApply)(void);
/// 放弃本次裁剪框。
@property(nonatomic, copy) void (^onCropCancel)(void);

- (instancetype)initWithScreen:(NSScreen *)screen;
/// 重建内容并贴到选区下方（空间不足自动翻到上方）。
- (void)showAnchoredTo:(NSRect)selectionCocoaGlobal;
/// 只按当前尺寸重新定位（拖拽选区时用，不重建内容）。
- (void)repositionAnchoredTo:(NSRect)selectionCocoaGlobal;
- (void)hide;
/// 切换当前工具（单选互斥，并刷新工具栏显示）。
- (void)selectTool:(FastyAnnotTool)tool;
/// 刷新工具栏按钮与二级选项选中态。
- (void)syncStyleControls;
/// 同步撤销 / 重做可用状态。
- (void)setCanUndo:(BOOL)canUndo canRedo:(BOOL)canRedo;
/// 是否有可见的二级选项栏（裁剪模式换文案用）。
- (BOOL)isVisible;
@end
