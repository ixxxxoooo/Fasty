// @author ixxxxoooo
// 截图遮罩画布：选区（拖拽 / 窗口吸附 / 手柄调整）+ 原地标注（工具栏、文字、撤销重做）。
// 交互对齐 jietu：选区一定下来就进原地标注，Esc 取消、↵ 确认、方向键微调选区。
#import "screenshot-overlay-internal.h"

/// 本模块日志（控制台过滤：[FastyCaptureCanvas]）。
static void FastyCaptureLog(NSString *fmt, ...) NS_FORMAT_FUNCTION(1, 2);
static void FastyCaptureLog(NSString *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    NSString *message = [[NSString alloc] initWithFormat:fmt arguments:args];
    va_end(args);
    NSLog(@"[FastyCaptureCanvas] %@", message);
}

static const CGFloat kFastyDimAlpha = 0.45;
static const CGFloat kFastyArmDelay = 0.12;      // 输入静默期：只吞「杂散单击」，拖拽随时接管
static const CGFloat kFastyDragActivation = 4.0; // 拖拽激活距离：小于此视作单击
static const CGFloat kFastyMinSelection = 6.0;   // 有效选区最小边长
static const CGFloat kFastyHandleSize = 9.0;     // 手柄边长（点）
static const CGFloat kFastyHandleHit = 8.0;      // 手柄命中半径（点）
static const CGFloat kFastyPreviewMaxPixels = 2048.0;
static const CGFloat kFastyPreviewZoomedMaxPixels = 3072.0; // 放大状态下的预览上限
static const CGFloat kFastyZoomMin = 0.25;   // 允许缩小到 25% 查看整体全貌
static const CGFloat kFastyZoomMax = 8.0;
static const NSInteger kFastyUndoLimit = 60;

static NSColor *FastySelectionColor(void) {
    return [NSColor colorWithSRGBRed:0.20 green:0.78 blue:0.35 alpha:1.0];
}

typedef NS_ENUM(NSInteger, FastyCanvasPhase) {
    FastyCanvasIdle = 0,
    FastyCanvasPressing,
    FastyCanvasSelecting,
};

typedef NS_ENUM(NSInteger, FastyCanvasDrag) {
    FastyDragNone = 0,
    FastyDragMove,
    FastyDragResize,
    FastyDragCrop,
    FastyDragDraw,
    FastyDragAnnotationMove,
    FastyDragAnnotationResize,
};

typedef NS_ENUM(NSInteger, FastyCanvasHandle) {
    FastyHandleNone = -1,
    FastyHandleTopLeft = 0,
    FastyHandleTop,
    FastyHandleTopRight,
    FastyHandleRight,
    FastyHandleBottomRight,
    FastyHandleBottom,
    FastyHandleBottomLeft,
    FastyHandleLeft,
};

static NSCursor *FastyCursorForHandle(FastyCanvasHandle handle) {
    switch (handle) {
        case FastyHandleTop:
        case FastyHandleBottom:
            return [NSCursor resizeUpDownCursor];
        case FastyHandleLeft:
        case FastyHandleRight:
            return [NSCursor resizeLeftRightCursor];
        case FastyHandleTopLeft:
        case FastyHandleBottomRight:
        case FastyHandleTopRight:
        case FastyHandleBottomLeft: {
            SEL sel = (handle == FastyHandleTopLeft || handle == FastyHandleBottomRight)
                ? NSSelectorFromString(@"_windowResizeNorthWestSouthEastCursor")
                : NSSelectorFromString(@"_windowResizeNorthEastSouthWestCursor");
            if ([NSCursor respondsToSelector:sel]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Warc-performSelector-leaks"
                return [NSCursor performSelector:sel];
#pragma clang diagnostic pop
            }
            return (handle == FastyHandleTopLeft || handle == FastyHandleBottomRight)
                ? [NSCursor resizeUpDownCursor] : [NSCursor resizeLeftRightCursor];
        }
        default:
            return nil;
    }
}

static NSCursor *FastyCursorForAnnotHandle(FastyAnnotHandle handle) {
    switch (handle) {
        case FastyAnnotHandleTop:
        case FastyAnnotHandleBottom:
            return [NSCursor resizeUpDownCursor];
        case FastyAnnotHandleLeft:
        case FastyAnnotHandleRight:
            return [NSCursor resizeLeftRightCursor];
        case FastyAnnotHandleTopLeft:
        case FastyAnnotHandleBottomRight:
        case FastyAnnotHandleTopRight:
        case FastyAnnotHandleBottomLeft: {
            SEL sel = (handle == FastyAnnotHandleTopLeft || handle == FastyAnnotHandleBottomRight)
                ? NSSelectorFromString(@"_windowResizeNorthWestSouthEastCursor")
                : NSSelectorFromString(@"_windowResizeNorthEastSouthWestCursor");
            if ([NSCursor respondsToSelector:sel]) {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Warc-performSelector-leaks"
                return [NSCursor performSelector:sel];
#pragma clang diagnostic pop
            }
            return (handle == FastyAnnotHandleTopLeft || handle == FastyAnnotHandleBottomRight)
                ? [NSCursor resizeUpDownCursor] : [NSCursor resizeLeftRightCursor];
        }
        case FastyAnnotHandleStart:
        case FastyAnnotHandleEnd:
            return [NSCursor crosshairCursor];
        default:
            return nil;
    }
}

#pragma mark - 画布

@interface FastyCaptureCanvasView : NSView <NSTextFieldDelegate>
@property(nonatomic, strong) FastyCaptureSession *session;
/// 本视图对应的静帧（显示器）。
@property(nonatomic, strong) FastyCaptureScreen *screenEntry;
@property(nonatomic, assign) NSUInteger screenIndex;
@property(nonatomic, assign) CGFloat primaryHeight;
@property(nonatomic, copy) NSArray<FastyWindowHit *> *windows;
@property(nonatomic, weak) FastyInlineToolbar *toolbar;

@property(nonatomic, assign) BOOL armed;
@property(nonatomic, assign) BOOL annotating;
@property(nonatomic, assign) BOOL highlightSuppressed;
@property(nonatomic, assign) FastyCanvasPhase phase;
@property(nonatomic, assign) FastyCanvasDrag drag;
@property(nonatomic, assign) FastyCanvasHandle activeHandle;
@property(nonatomic, assign) NSPoint anchor;
@property(nonatomic, assign) NSPoint dragStart;
@property(nonatomic, assign) NSRect dragRect;
/// 本次拖拽是否已记录过「实时洞口」日志（避免每帧刷屏）
@property(nonatomic, assign) BOOL loggedDragHole;
/// 本次悬停是否已记录过高亮日志
@property(nonatomic, assign) BOOL loggedWindowHover;
/// 显示缩放：选区按该倍数放大显示（1 = 原始点尺寸）。导出仍按选区裁剪，不受影响。
@property(nonatomic, assign) CGFloat zoom;
/// 显示中心相对选区中心的偏移（选区本地单位；随 zoom 一起放大）
@property(nonatomic, assign) NSPoint zoomOffset;
/// 调整选区时用于「手柄跟手」的起始显示矩形
@property(nonatomic, assign) NSRect dragStartDisplayRect;
@property(nonatomic, assign) NSRect dragStartSelection;
@property(nonatomic, strong) FastyWindowHit *hoverWindow;
@property(nonatomic, strong) FastyAnnotation *draft;
@property(nonatomic, strong) FastyAnnotation *cropDraft;
@property(nonatomic, strong) FastyAnnotation *selectedAnnotation;
@property(nonatomic, assign) FastyAnnotHandle activeAnnotHandle;
@property(nonatomic, strong) FastyAnnotation *dragStartAnnotation;
@property(nonatomic, strong) FastyAnnotation *editingTextAnnotation;
@property(nonatomic, assign) BOOL hasPushedUndoForStyleAdjustment;
@property(nonatomic, strong) NSTextField *textField;
@property(nonatomic, assign) NSPoint textAnchorBase;
@property(nonatomic, assign) CGImageRef previewImage; // +1
@property(nonatomic, assign) NSRect previewRect;

@property(nonatomic, copy) void (^onCancel)(void);
@property(nonatomic, copy) void (^onConfirm)(void);
@property(nonatomic, copy) void (^onSave)(void);
@property(nonatomic, copy) void (^onPin)(void);

- (void)armAfterDelay:(BOOL)enterAnnotating;
- (void)enterAnnotating;
- (void)refreshPreview;
- (void)pushUndo;
- (void)undo;
- (void)redo;
- (void)applyCrop;
- (void)cancelCrop;
- (void)syncToolbar;
- (void)resetZoom;
- (void)applyCurrentStyleToSelectedAnnotation;
- (void)syncToolbarToAnnotation:(FastyAnnotation *)annot;
- (void)beginTextEditingAtLocal:(NSPoint)local
               withExistingText:(nullable NSString *)existingText
                       fontSize:(CGFloat)fontSize
                          color:(nullable NSColor *)color
                     anchorBase:(NSPoint)anchorBase;
@end

@implementation FastyCaptureCanvasView

- (instancetype)initWithFrame:(NSRect)frameRect {
    self = [super initWithFrame:frameRect];
    if (self) {
        _zoom = 1.0;
    }
    return self;
}

- (void)dealloc {
    if (_previewImage) {
        CGImageRelease(_previewImage);
        _previewImage = NULL;
    }
}

- (BOOL)isOpaque {
    return self.session.dimsBackdrop;
}

- (BOOL)acceptsFirstResponder {
    return YES;
}

- (BOOL)acceptsFirstMouse:(NSEvent *)event {
    (void)event;
    return YES;
}

#pragma mark 坐标换算

/// local 点 → Cocoa 全局点
- (NSPoint)cocoaPointFromLocal:(NSPoint)local {
    return NSMakePoint(local.x + self.screenEntry.frame.origin.x,
                       local.y + self.screenEntry.frame.origin.y);
}

/// 选区 → 本视图 local rect（不缩放）
- (NSRect)localRectForSelection {
    NSRect selection = self.session.selection;
    NSRect frame = self.screenEntry.frame;
    return NSMakeRect(selection.origin.x - frame.origin.x, selection.origin.y - frame.origin.y,
                      selection.size.width, selection.size.height);
}

/// 有效显示倍率（未初始化 / 异常值都按 1:1 处理）
- (CGFloat)effectiveZoom {
    return self.zoom > 0.01 ? self.zoom : 1.0;
}

/// 实际显示矩形：选区按 zoom 放大，并叠加缩放偏移。洞口、边框、手柄、预览都以它为准。
- (NSRect)localDisplayRect {
    NSRect selection = [self localRectForSelection];
    CGFloat zoom = [self effectiveZoom];
    CGFloat width = selection.size.width * zoom;
    CGFloat height = selection.size.height * zoom;
    NSPoint center = NSMakePoint(NSMidX(selection) + self.zoomOffset.x * zoom,
                                 NSMidY(selection) + self.zoomOffset.y * zoom);
    return NSMakeRect(center.x - width / 2.0, center.y - height / 2.0, width, height);
}

/// 显示矩形（Cocoa 全局）：工具栏贴它、缩放时跟着走
- (NSRect)globalDisplayRect {
    NSRect local = [self localDisplayRect];
    NSPoint origin = [self cocoaPointFromLocal:local.origin];
    return NSMakeRect(origin.x, origin.y, local.size.width, local.size.height);
}

/// 把显示矩形反推成选区（缩放/调整后统一走这里，保证两者一致）
- (void)applyDisplayRectToSelection:(NSRect)display {
    CGFloat zoom = [self effectiveZoom];
    NSRect selection = [self localRectForSelection];
    NSPoint center = NSMakePoint(NSMidX(display) - self.zoomOffset.x * zoom,
                                 NSMidY(display) - self.zoomOffset.y * zoom);
    NSRect local = NSMakeRect(center.x - display.size.width / (2.0 * zoom),
                              center.y - display.size.height / (2.0 * zoom),
                              display.size.width / zoom, display.size.height / zoom);
    if (local.size.width < kFastyMinSelection || local.size.height < kFastyMinSelection) {
        return;
    }
    (void)selection;
    [self applySelectionLocalRect:local];
}

/// 缩放后只保证「显示中心不跑出屏幕」：显示区允许探出屏幕，
/// 这样以光标为锚点缩放时锚点才能严格保持不动（硬塞回屏内会让锚点漂移）。
- (void)clampZoomOffset {
    NSRect display = [self localDisplayRect];
    NSRect bounds = self.bounds;
    CGFloat dx = 0;
    CGFloat dy = 0;
    if (NSMidX(display) < NSMinX(bounds)) {
        dx = NSMinX(bounds) - NSMidX(display);
    } else if (NSMidX(display) > NSMaxX(bounds)) {
        dx = NSMaxX(bounds) - NSMidX(display);
    }
    if (NSMidY(display) < NSMinY(bounds)) {
        dy = NSMinY(bounds) - NSMidY(display);
    } else if (NSMidY(display) > NSMaxY(bounds)) {
        dy = NSMaxY(bounds) - NSMidY(display);
    }
    if (dx != 0 || dy != 0) {
        CGFloat zoom = [self effectiveZoom];
        self.zoomOffset = NSMakePoint(self.zoomOffset.x + dx / zoom, self.zoomOffset.y + dy / zoom);
    }
}

/// 以光标为锚点缩放（滚轮 / 触控板捏合）：光标下的内容保持不动
- (void)zoomBy:(CGFloat)factor atLocal:(NSPoint)local {
    if (!self.annotating || ![self ownsSelection]) {
        return;
    }
    CGFloat oldZoom = [self effectiveZoom];
    CGFloat newZoom = MAX(kFastyZoomMin, MIN(kFastyZoomMax, oldZoom * factor));
    if (fabs(newZoom - oldZoom) < 0.001) {
        return;
    }
    NSRect display = [self localDisplayRect];
    // 光标处的选区本地坐标（缩放前后必须落在同一个屏幕位置）
    NSPoint base = NSMakePoint((local.x - display.origin.x) / oldZoom,
                               (local.y - display.origin.y) / oldZoom);
    self.zoom = newZoom;
    if (fabs(newZoom - 1.0) < 0.001) {
        self.zoomOffset = NSZeroPoint; // 回到 1:1 时归零，避免偏移累积
    } else {
        NSRect selection = [self localRectForSelection];
        NSPoint center = NSMakePoint(NSMidX(selection) + self.zoomOffset.x * newZoom,
                                     NSMidY(selection) + self.zoomOffset.y * newZoom);
        // 让 base 点落在光标处：center = local - (base - selSize/2) * newZoom
        NSPoint wanted = NSMakePoint(local.x - (base.x - selection.size.width / 2.0) * newZoom,
                                     local.y - (base.y - selection.size.height / 2.0) * newZoom);
        self.zoomOffset = NSMakePoint((wanted.x - NSMidX(selection)) / newZoom,
                                      (wanted.y - NSMidY(selection)) / newZoom);
        (void)center;
    }
    [self clampZoomOffset];
    [self syncToolbar];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

/// 窗口 CG frame → 本视图 local rect
- (NSRect)localRectForWindow:(FastyWindowHit *)hit {
    NSRect cocoa = FastyRectCGToCocoa(hit.cgFrame, self.primaryHeight);
    NSRect frame = self.screenEntry.frame;
    NSRect local = NSMakeRect(cocoa.origin.x - frame.origin.x, cocoa.origin.y - frame.origin.y,
                              cocoa.size.width, cocoa.size.height);
    return NSIntersectionRect(local, self.bounds);
}

/// local 点 → 底图点位坐标（选区内，按缩放换算）
- (NSPoint)basePointFromLocal:(NSPoint)local {
    NSRect display = [self localDisplayRect];
    CGFloat zoom = [self effectiveZoom];
    NSRect selection = [self localRectForSelection];
    NSPoint base = NSMakePoint((local.x - display.origin.x) / zoom,
                               (local.y - display.origin.y) / zoom);
    return NSMakePoint(MAX(0.0, MIN(base.x, selection.size.width)),
                       MAX(0.0, MIN(base.y, selection.size.height)));
}

/// 底图点位坐标 → local 点（按缩放换算）
- (NSPoint)localPointFromBase:(NSPoint)base {
    NSRect display = [self localDisplayRect];
    CGFloat zoom = [self effectiveZoom];
    return NSMakePoint(display.origin.x + base.x * zoom, display.origin.y + base.y * zoom);
}

/// 本屏是否为选区所在屏。
- (BOOL)ownsSelection {
    return (NSInteger)self.screenIndex == self.session.selectionScreen;
}

#pragma mark 绘制

- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    NSRect bounds = self.bounds;
    CGContextRef ctx = NSGraphicsContext.currentContext.CGContext;
    NSColor *dim = [NSColor colorWithWhite:0 alpha:kFastyDimAlpha];

    if (self.session.dimsBackdrop) {
        CGContextSetRGBFillColor(ctx, 0, 0, 0, 1.0);
        CGContextFillRect(ctx, NSRectToCGRect(bounds));
    }
    if (self.screenEntry.image) {
        CGContextSaveGState(ctx);
        CGContextSetInterpolationQuality(ctx, kCGInterpolationNone);
        CGContextDrawImage(ctx, NSRectToCGRect(bounds), self.screenEntry.image);
        CGContextRestoreGState(ctx);
    }

    // 洞口来源：标注中取选区；拖拽中取实时草稿（松手前也要看得见选框）；否则取悬停窗口。
    // 只有「洞口来自会话选区」时才需要判断本屏是不是选区所在屏；拖拽与窗口悬停都是
    // 本屏自己的局部行为，不能被该判断拦掉——窗口悬停高亮此前正是这样画不出来的。
    NSRect hole = NSZeroRect;
    BOOL windowHover = NO;
    BOOL holeFromSession = NO;
    if (self.annotating) {
        hole = [self localDisplayRect];
        holeFromSession = YES;
    } else if (self.phase == FastyCanvasSelecting) {
        hole = self.dragRect;
        if (!self.loggedDragHole && hole.size.width > 0.5 && hole.size.height > 0.5) {
            self.loggedDragHole = YES;
            FastyCaptureLog(@"框选中：实时洞口 %.0fx%.0f @ (%.0f,%.0f)",
                            hole.size.width, hole.size.height, hole.origin.x, hole.origin.y);
        }
    } else if (self.hoverWindow && !self.highlightSuppressed) {
        hole = [self localRectForWindow:self.hoverWindow];
        windowHover = YES;
        if (hole.size.width > 0.5 && hole.size.height > 0.5 && !self.loggedWindowHover) {
            self.loggedWindowHover = YES;
            FastyCaptureLog(@"窗口悬停：高亮 %@ %.0fx%.0f", self.hoverWindow.displayName,
                            hole.size.width, hole.size.height);
        }
    }
    if (holeFromSession && ![self ownsSelection]) {
        hole = NSZeroRect;
    }
    if (hole.size.width <= 0.5 || hole.size.height <= 0.5) {
        if (self.session.dimsBackdrop) {
            [dim setFill];
            NSRectFillUsingOperation(bounds, NSCompositingOperationSourceOver);
        }
        return;
    }

    // 四条边压暗（洞口内不动）
    [dim setFill];
    NSRect bands[4] = {
        NSMakeRect(NSMinX(bounds), NSMaxY(hole), NSWidth(bounds), NSMaxY(bounds) - NSMaxY(hole)),
        NSMakeRect(NSMinX(bounds), NSMinY(bounds), NSWidth(bounds), NSMinY(hole) - NSMinY(bounds)),
        NSMakeRect(NSMinX(bounds), NSMinY(hole), NSMinX(hole) - NSMinX(bounds), NSHeight(hole)),
        NSMakeRect(NSMaxX(hole), NSMinY(hole), NSMaxX(bounds) - NSMaxX(hole), NSHeight(hole)),
    };
    for (int i = 0; i < 4; i++) {
        if (bands[i].size.width > 0.4 && bands[i].size.height > 0.4) {
            NSRectFillUsingOperation(bands[i], NSCompositingOperationSourceOver);
        }
    }

    // 缩放状态下的选区底图（洞口内按倍率重采样绘制，实现真正的缩放）
    if (self.annotating && (fabs(self.zoom - 1.0) > 0.001 || !NSEqualPoints(self.zoomOffset, NSZeroPoint))) {
        CGImageRef base = [self.session baseImage];
        if (base) {
            CGContextSaveGState(ctx);
            CGContextClipToRect(ctx, NSRectToCGRect(hole));
            CGContextSetInterpolationQuality(ctx, kCGInterpolationHigh);
            CGContextDrawImage(ctx, NSRectToCGRect(hole), base);
            CGContextRestoreGState(ctx);
            CGImageRelease(base);
        }
    }

    // 标注预览层（透明底，叠在静帧上）
    if (self.annotating && self.previewImage && !NSIsEmptyRect(self.previewRect)) {
        CGContextSaveGState(ctx);
        CGContextSetInterpolationQuality(ctx, kCGInterpolationHigh);
        CGContextDrawImage(ctx, NSRectToCGRect(self.previewRect), self.previewImage);
        CGContextRestoreGState(ctx);
    }

    // 裁剪草稿：选区内除草稿外再压暗一层
    if (self.annotating && self.cropDraft && [self.cropDraft isMeaningful]) {
        NSRect crop = [self localPointFromBaseRect:self.cropDraft.rect];
        crop = NSIntersectionRect(crop, hole);
        [dim setFill];
        NSRect cropBands[4] = {
            NSMakeRect(NSMinX(hole), NSMaxY(crop), NSWidth(hole), NSMaxY(hole) - NSMaxY(crop)),
            NSMakeRect(NSMinX(hole), NSMinY(hole), NSWidth(hole), NSMinY(crop) - NSMinY(hole)),
            NSMakeRect(NSMinX(hole), NSMinY(crop), NSMinX(crop) - NSMinX(hole), NSHeight(crop)),
            NSMakeRect(NSMaxX(crop), NSMinY(crop), NSMaxX(hole) - NSMaxX(crop), NSHeight(crop)),
        };
        for (int i = 0; i < 4; i++) {
            if (cropBands[i].size.width > 0.4 && cropBands[i].size.height > 0.4) {
                NSRectFillUsingOperation(cropBands[i], NSCompositingOperationSourceOver);
            }
        }
        NSBezierPath *dashed = [NSBezierPath bezierPathWithRect:NSInsetRect(crop, 0.5, 0.5)];
        dashed.lineWidth = 1.0;
        CGFloat pattern[2] = {5.0, 3.0};
        [dashed setLineDash:pattern count:2 phase:0];
        [[FastySelectionColor() colorWithAlphaComponent:0.95] setStroke];
        [dashed stroke];
    }

    // 边框
    NSColor *border = self.annotating ? FastySelectionColor() : [NSColor colorWithWhite:1 alpha:0.95];
    NSBezierPath *path = [NSBezierPath bezierPathWithRect:NSInsetRect(hole, 0.5, 0.5)];
    path.lineWidth = self.annotating ? 1.5 : (windowHover ? 2.0 : 1.0);
    [border setStroke];
    [path stroke];

    if (!self.annotating && windowHover) {
        [self drawWindowLabelForHole:hole];
    } else if (!self.annotating) {
        // 拖拽中 / 悬停窗口：显示当前框的像素尺寸
        [self drawSizeBadgeForHole:hole];
    }
    // 选中的标注高亮虚线框与控制手柄（参考 jietu InlineSelectionLayers）
    if (self.annotating && self.selectedAnnotation) {
        [self drawSelectedAnnotationOverlay:self.selectedAnnotation];
    }

    // 标注模式下手柄常驻可见，允许随时二次调整选区
    if (self.annotating && !(self.cropDraft && [self.cropDraft isMeaningful])) {
        [self drawHandlesForHole:hole];
    }
}

- (void)drawSelectedAnnotationOverlay:(FastyAnnotation *)annot {
    NSRect baseBox = [annot bounds];
    NSRect localBox = [self localPointFromBaseRect:baseBox];
    if (localBox.size.width < 1 || localBox.size.height < 1) {
        return;
    }
    // 蓝色细虚线选框
    NSBezierPath *boxPath = [NSBezierPath bezierPathWithRect:NSInsetRect(localBox, -2.0, -2.0)];
    CGFloat pattern[2] = {4.0, 2.0};
    [boxPath setLineDash:pattern count:2 phase:0];
    boxPath.lineWidth = 1.2;
    [[NSColor colorWithSRGBRed:0.04 green:0.52 blue:1.0 alpha:0.95] setStroke];
    [boxPath stroke];

    // 控制手柄
    NSDictionary<NSNumber *, NSValue *> *handles = [annot handles];
    CGFloat handleRadius = 4.0;
    for (NSNumber *key in handles) {
        (void)key;
        NSPoint basePt = [handles[key] pointValue];
        NSPoint localPt = [self localPointFromBase:basePt];
        NSRect hRect = NSMakeRect(localPt.x - handleRadius, localPt.y - handleRadius,
                                  handleRadius * 2.0, handleRadius * 2.0);
        NSBezierPath *circle = [NSBezierPath bezierPathWithOvalInRect:hRect];
        [[NSColor whiteColor] setFill];
        [circle fill];
        [[NSColor colorWithSRGBRed:0.04 green:0.52 blue:1.0 alpha:0.95] setStroke];
        circle.lineWidth = 1.2;
        [circle stroke];
    }
}

- (FastyAnnotHandle)annotHandleAtLocal:(NSPoint)local {
    if (!self.selectedAnnotation) {
        return FastyAnnotHandleNone;
    }
    CGFloat hitRadius = 8.0;
    NSDictionary<NSNumber *, NSValue *> *handles = [self.selectedAnnotation handles];
    for (NSNumber *key in handles) {
        NSPoint basePt = [handles[key] pointValue];
        NSPoint localPt = [self localPointFromBase:basePt];
        if (hypot(local.x - localPt.x, local.y - localPt.y) <= hitRadius) {
            return (FastyAnnotHandle)key.integerValue;
        }
    }
    return FastyAnnotHandleNone;
}

- (FastyAnnotation *)annotationAtLocal:(NSPoint)local {
    NSPoint base = [self basePointFromLocal:local];
    CGFloat tol = 8.0 / MAX(0.2, [self effectiveZoom]);
    for (NSInteger i = (NSInteger)self.session.annotations.count - 1; i >= 0; i--) {
        FastyAnnotation *annot = self.session.annotations[i];
        if ([annot containsPoint:base tolerance:tol]) {
            return annot;
        }
    }
    return nil;
}

- (void)replaceAnnotation:(FastyAnnotation *)oldAnnot with:(FastyAnnotation *)newAnnot {
    NSUInteger idx = [self.session.annotations indexOfObject:oldAnnot];
    if (idx != NSNotFound) {
        self.session.annotations[idx] = newAnnot;
    }
}

- (void)syncToolbarToAnnotation:(FastyAnnotation *)annot {
    if (!annot) return;
    FastyAnnotStyle *style = [FastyAnnotStyle shared];
    if (annot.tool == FastyAnnotToolHighlight) {
        style.highlightColor = annot.color;
        style.highlightLineWidth = annot.lineWidth;
    } else {
        style.color = annot.color;
        style.lineWidth = annot.lineWidth;
        style.fill = annot.fill;
        style.arrowStyle = annot.arrowStyle;
        style.rectRounded = annot.roundedCorner;
        style.textStroke = annot.textStroke;
        style.fontSize = annot.fontSize;
        if (annot.tool == FastyAnnotToolPixelate) style.mosaicBlock = annot.aux;
        if (annot.tool == FastyAnnotToolBlur) style.blurRadius = annot.aux;
        if (annot.tool == FastyAnnotToolEraser) style.eraserSize = annot.aux;
    }
    [self.toolbar syncStyleControls];
}

- (void)applyCurrentStyleToSelectedAnnotation {
    if (!self.selectedAnnotation) {
        return;
    }
    FastyAnnotStyle *style = [FastyAnnotStyle shared];
    if (!self.hasPushedUndoForStyleAdjustment) {
        [self pushUndo];
        self.hasPushedUndoForStyleAdjustment = YES;
    }
    self.selectedAnnotation.color = [style activeColor];
    if (self.selectedAnnotation.tool == FastyAnnotToolHighlight) {
        self.selectedAnnotation.lineWidth = style.highlightLineWidth;
    } else if (self.selectedAnnotation.tool == FastyAnnotToolText) {
        self.selectedAnnotation.fontSize = style.fontSize;
        self.selectedAnnotation.textStroke = style.textStroke;
        NSDictionary *attrs = @{NSFontAttributeName : [NSFont systemFontOfSize:style.fontSize weight:NSFontWeightSemibold]};
        NSSize sz = [self.selectedAnnotation.text sizeWithAttributes:attrs];
        self.selectedAnnotation.rect = NSMakeRect(self.selectedAnnotation.rect.origin.x,
                                                  self.selectedAnnotation.rect.origin.y,
                                                  MAX(1.0, sz.width), MAX(1.0, sz.height));
    } else if (self.selectedAnnotation.tool == FastyAnnotToolPixelate) {
        self.selectedAnnotation.aux = style.mosaicBlock;
    } else if (self.selectedAnnotation.tool == FastyAnnotToolBlur) {
        self.selectedAnnotation.aux = style.blurRadius;
    } else if (self.selectedAnnotation.tool == FastyAnnotToolEraser) {
        self.selectedAnnotation.aux = style.eraserSize;
    } else {
        self.selectedAnnotation.lineWidth = style.lineWidth;
        self.selectedAnnotation.fill = style.fill;
        self.selectedAnnotation.arrowStyle = style.arrowStyle;
        self.selectedAnnotation.roundedCorner = style.rectRounded;
    }
}

- (NSRect)localPointFromBaseRect:(NSRect)base {
    NSPoint origin = [self localPointFromBase:base.origin];
    NSPoint end = [self localPointFromBase:NSMakePoint(NSMaxX(base), NSMaxY(base))];
    return NSMakeRect(origin.x, origin.y, end.x - origin.x, end.y - origin.y);
}

- (void)drawHandlesForHole:(NSRect)hole {
    CGFloat half = kFastyHandleSize / 2.0;
    NSPoint points[8] = {
        NSMakePoint(NSMinX(hole), NSMaxY(hole)), NSMakePoint(NSMidX(hole), NSMaxY(hole)),
        NSMakePoint(NSMaxX(hole), NSMaxY(hole)), NSMakePoint(NSMaxX(hole), NSMidY(hole)),
        NSMakePoint(NSMaxX(hole), NSMinY(hole)), NSMakePoint(NSMidX(hole), NSMinY(hole)),
        NSMakePoint(NSMinX(hole), NSMinY(hole)), NSMakePoint(NSMinX(hole), NSMidY(hole)),
    };
    for (int i = 0; i < 8; i++) {
        NSRect box = NSMakeRect(points[i].x - half, points[i].y - half, kFastyHandleSize, kFastyHandleSize);
        NSBezierPath *handle = [NSBezierPath bezierPathWithRoundedRect:box xRadius:2.5 yRadius:2.5];
        [[NSColor whiteColor] setFill];
        [handle fill];
        [[FastySelectionColor() colorWithAlphaComponent:0.9] setStroke];
        handle.lineWidth = 1.2;
        [handle stroke];
    }
}

- (void)drawSizeBadgeForHole:(NSRect)hole {
    FastyCaptureScreen *entry = self.screenEntry;
    CGFloat scale = [entry scale];
    // 徽章报的是「裁剪出来的像素尺寸」，缩放下额外标出倍率
    NSRect selection = [self localRectForSelection];
    NSString *label = [NSString stringWithFormat:@"%d × %d",
                       (int)lround(selection.size.width * scale),
                       (int)lround(selection.size.height * scale)];
    if (fabs(self.zoom - 1.0) > 0.01) {
        label = [label stringByAppendingFormat:@"  %.0f%%", self.zoom * 100];
    }
    [self drawBadgeWithLabel:label aboveHole:hole];
}

- (void)drawWindowLabelForHole:(NSRect)hole {
    FastyWindowHit *hit = self.hoverWindow;
    if (!hit) {
        return;
    }
    CGFloat scale = [self.screenEntry scale];
    NSString *label = [NSString stringWithFormat:@"%@  %d × %d", hit.displayName,
                       (int)lround(hole.size.width * scale), (int)lround(hole.size.height * scale)];
    [self drawBadgeWithLabel:label aboveHole:hole];
}

- (void)drawBadgeWithLabel:(NSString *)label aboveHole:(NSRect)hole {
    NSDictionary *attrs = @{
        NSFontAttributeName : [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium],
        NSForegroundColorAttributeName : NSColor.whiteColor,
    };
    NSSize textSize = [label sizeWithAttributes:attrs];
    CGFloat padX = 6.0;
    CGFloat padY = 3.0;
    NSRect badge = NSMakeRect(hole.origin.x,
                              MIN(NSMaxY(hole) + 6.0, NSMaxY(self.bounds) - textSize.height - padY * 2.0),
                              textSize.width + padX * 2.0, textSize.height + padY * 2.0);
    if (NSMaxX(badge) > NSMaxX(self.bounds)) {
        badge.origin.x = NSMaxX(self.bounds) - badge.size.width;
    }
    NSBezierPath *badgePath = [NSBezierPath bezierPathWithRoundedRect:badge xRadius:4 yRadius:4];
    [[NSColor colorWithWhite:0 alpha:0.72] setFill];
    [badgePath fill];
    [label drawAtPoint:NSMakePoint(badge.origin.x + padX, badge.origin.y + padY) withAttributes:attrs];
}

#pragma mark 光标

- (void)resetCursorRects {
    if (!self.armed) {
        return;
    }
    NSCursor *cursor = [NSCursor crosshairCursor];
    if (self.annotating) {
        FastyAnnotTool tool = [FastyAnnotStyle shared].tool;
        cursor = tool == FastyAnnotToolText ? [NSCursor IBeamCursor] : [NSCursor crosshairCursor];
    }
    [self addCursorRect:self.bounds cursor:cursor];
}

#pragma mark 选区几何

- (NSRect)normalizeRectFrom:(NSPoint)from to:(NSPoint)to square:(BOOL)square {
    CGFloat dx = to.x - from.x;
    CGFloat dy = to.y - from.y;
    if (square) {
        CGFloat side = MAX(fabs(dx), fabs(dy));
        dx = dx < 0 ? -side : side;
        dy = dy < 0 ? -side : side;
    }
    NSRect rect = NSMakeRect(MIN(from.x, from.x + dx), MIN(from.y, from.y + dy), fabs(dx), fabs(dy));
    return NSIntersectionRect(rect, self.bounds);
}

- (FastyCanvasHandle)handleAtLocal:(NSPoint)local {
    if (!self.annotating) {
        return FastyHandleNone;
    }
    NSRect hole = [self localDisplayRect];
    if (hole.size.width < 1 || hole.size.height < 1) {
        return FastyHandleNone;
    }
    NSPoint points[8] = {
        NSMakePoint(NSMinX(hole), NSMaxY(hole)), NSMakePoint(NSMidX(hole), NSMaxY(hole)),
        NSMakePoint(NSMaxX(hole), NSMaxY(hole)), NSMakePoint(NSMaxX(hole), NSMidY(hole)),
        NSMakePoint(NSMaxX(hole), NSMinY(hole)), NSMakePoint(NSMidX(hole), NSMinY(hole)),
        NSMakePoint(NSMinX(hole), NSMinY(hole)), NSMakePoint(NSMinX(hole), NSMidY(hole)),
    };
    for (int i = 0; i < 8; i++) {
        if (fabs(local.x - points[i].x) <= kFastyHandleHit && fabs(local.y - points[i].y) <= kFastyHandleHit) {
            return (FastyCanvasHandle)i;
        }
    }
    // 允许拖拽 4 条边框（5px 容差）调整选区尺寸
    const CGFloat edgeHit = 5.0;
    BOOL inX = local.x >= NSMinX(hole) - edgeHit && local.x <= NSMaxX(hole) + edgeHit;
    BOOL inY = local.y >= NSMinY(hole) - edgeHit && local.y <= NSMaxY(hole) + edgeHit;
    if (inX && fabs(local.y - NSMaxY(hole)) <= edgeHit) {
        return FastyHandleTop;
    }
    if (inX && fabs(local.y - NSMinY(hole)) <= edgeHit) {
        return FastyHandleBottom;
    }
    if (inY && fabs(local.x - NSMinX(hole)) <= edgeHit) {
        return FastyHandleLeft;
    }
    if (inY && fabs(local.x - NSMaxX(hole)) <= edgeHit) {
        return FastyHandleRight;
    }
    return FastyHandleNone;
}

/// 按手柄拖动：在**显示空间**里算新矩形（手柄严格跟手），再按 zoom 反推选区。
- (void)applyResizeToLocal:(NSPoint)local {
    NSRect start = NSIsEmptyRect(self.dragStartDisplayRect)
        ? [self localDisplayRect] : self.dragStartDisplayRect;
    CGFloat minX = NSMinX(start);
    CGFloat maxX = NSMaxX(start);
    CGFloat minY = NSMinY(start);
    CGFloat maxY = NSMaxY(start);
    switch (self.activeHandle) {
        case FastyHandleTopLeft: minX = local.x; maxY = local.y; break;
        case FastyHandleTop: maxY = local.y; break;
        case FastyHandleTopRight: maxX = local.x; maxY = local.y; break;
        case FastyHandleRight: maxX = local.x; break;
        case FastyHandleBottomRight: maxX = local.x; minY = local.y; break;
        case FastyHandleBottom: minY = local.y; break;
        case FastyHandleBottomLeft: minX = local.x; minY = local.y; break;
        case FastyHandleLeft: minX = local.x; break;
        default: return;
    }
    NSRect display = NSIntersectionRect(
        NSMakeRect(MIN(minX, maxX), MIN(minY, maxY), fabs(maxX - minX), fabs(maxY - minY)),
        self.bounds);
    if (display.size.width < kFastyMinSelection || display.size.height < kFastyMinSelection) {
        return;
    }
    [self applyDisplayRectToSelection:display];
}

- (void)applySelectionLocalRect:(NSRect)local {
    NSPoint origin = [self cocoaPointFromLocal:local.origin];
    self.session.selection = NSMakeRect(origin.x, origin.y, local.size.width, local.size.height);
}

/// 选区平移后保持在本屏静帧内。
- (void)moveSelectionByLocalDelta:(NSPoint)delta {
    NSRect start = self.dragStartSelection;
    NSRect frame = self.screenEntry.frame;
    NSRect local = NSMakeRect(start.origin.x - frame.origin.x + delta.x,
                              start.origin.y - frame.origin.y + delta.y,
                              start.size.width, start.size.height);
    if (NSMinX(local) < NSMinX(self.bounds)) {
        local.origin.x = NSMinX(self.bounds);
    }
    if (NSMinY(local) < NSMinY(self.bounds)) {
        local.origin.y = NSMinY(self.bounds);
    }
    if (NSMaxX(local) > NSMaxX(self.bounds)) {
        local.origin.x = NSMaxX(self.bounds) - local.size.width;
    }
    if (NSMaxY(local) > NSMaxY(self.bounds)) {
        local.origin.y = NSMaxY(self.bounds) - local.size.height;
    }
    [self applySelectionLocalRect:local];
}

#pragma mark 事件

- (void)updateHoveredWindowAtLocal:(NSPoint)local {
    FastyWindowHit *hit = FastyFrontmostWindow([self cocoaPointFromLocal:local],
                                               self.windows, self.primaryHeight);
    if (hit != self.hoverWindow) {
        self.hoverWindow = hit;
        self.loggedWindowHover = NO;
        [self setNeedsDisplay:YES];
    }
}

- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    for (NSTrackingArea *area in [self.trackingAreas copy]) {
        [self removeTrackingArea:area];
    }
    [self addTrackingArea:[[NSTrackingArea alloc]
        initWithRect:self.bounds
             options:NSTrackingMouseMoved | NSTrackingActiveAlways | NSTrackingInVisibleRect | NSTrackingMouseEnteredAndExited
               owner:self
            userInfo:nil]];
}

- (void)mouseMoved:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    NSPoint local = [self convertPoint:event.locationInWindow fromView:nil];
    if (self.annotating) {
        if (self.selectedAnnotation) {
            FastyAnnotHandle annotHandle = [self annotHandleAtLocal:local];
            if (annotHandle != FastyAnnotHandleNone) {
                NSCursor *c = FastyCursorForAnnotHandle(annotHandle);
                if (c) {
                    [c set];
                    return;
                }
            }
        }
        FastyCanvasHandle handle = [self handleAtLocal:local];
        if (handle != FastyHandleNone) {
            NSCursor *cursor = FastyCursorForHandle(handle);
            if (cursor) {
                [cursor set];
                return;
            }
        }
        NSRect hole = [self localDisplayRect];
        if (NSPointInRect(local, hole)) {
            if (self.selectedAnnotation && [self.selectedAnnotation containsPoint:[self basePointFromLocal:local] tolerance:4.0]) {
                [[NSCursor openHandCursor] set];
                return;
            }
            FastyAnnotTool tool = [FastyAnnotStyle shared].tool;
            if (tool == FastyAnnotToolNone) {
                FastyAnnotation *hit = [self annotationAtLocal:local];
                if (hit) {
                    [[NSCursor openHandCursor] set];
                } else {
                    [[NSCursor openHandCursor] set];
                }
            } else if (tool == FastyAnnotToolText) {
                [[NSCursor IBeamCursor] set];
            } else {
                [[NSCursor crosshairCursor] set];
            }
            return;
        }
        [[NSCursor arrowCursor] set];
        return;
    }
    [self updateHoveredWindowAtLocal:local];
}

- (void)mouseExited:(NSEvent *)event {
    (void)event;
    if (self.hoverWindow) {
        self.hoverWindow = nil;
        [self setNeedsDisplay:YES];
    }
    [[NSCursor arrowCursor] set];
}

- (void)mouseDown:(NSEvent *)event {
    NSPoint local = [self convertPoint:event.locationInWindow fromView:nil];
    self.dragStart = local;
    self.hasPushedUndoForStyleAdjustment = NO;
    FastyAnnotStyle *style = [FastyAnnotStyle shared];

    if (self.annotating && [self ownsSelection]) {
        // 正在输入文字时先落实这一条，避免文字框和图形同时挂在半成品状态
        if (self.textField) {
            NSPoint fieldPoint = [self.textField convertPoint:event.locationInWindow fromView:nil];
            if (!NSPointInRect(fieldPoint, self.textField.bounds)) {
                [self commitTextEditing];
            } else {
                return;
            }
        }
        if (style.tool == FastyAnnotToolCrop) {
            self.drag = FastyDragCrop;
            self.anchor = local;
            [self setNeedsDisplay:YES];
            return;
        }
        // 1) 命中已选中标注的手柄优先：随时拉伸/调整大小
        if (self.selectedAnnotation) {
            FastyAnnotHandle annotHandle = [self annotHandleAtLocal:local];
            if (annotHandle != FastyAnnotHandleNone) {
                self.drag = FastyDragAnnotationResize;
                self.activeAnnotHandle = annotHandle;
                self.dragStartAnnotation = [self.selectedAnnotation copyAnnotation];
                return;
            }
        }
        // 2) 手柄 / 选框边缘优先：任何工具下都能调整选区，不必先切回「选择」工具
        FastyCanvasHandle handle = [self handleAtLocal:local];
        if (handle != FastyHandleNone) {
            self.drag = FastyDragResize;
            self.activeHandle = handle;
            self.dragStartDisplayRect = [self localDisplayRect];
            return;
        }
        // 3) 命中已有标注：非自由画笔/高亮工具下，点击可选中、拖拽平移，双击文字可重新编辑
        if (style.tool != FastyAnnotToolPen && style.tool != FastyAnnotToolHighlight) {
            FastyAnnotation *hit = [self annotationAtLocal:local];
            if (hit) {
                self.selectedAnnotation = hit;
                [self syncToolbarToAnnotation:hit];
                if (event.clickCount >= 2 && hit.tool == FastyAnnotToolText) {
                    self.editingTextAnnotation = hit;
                    [self.session.annotations removeObject:hit];
                    self.selectedAnnotation = nil;
                    [self beginTextEditingAtLocal:[self localPointFromBase:hit.rect.origin]
                                 withExistingText:hit.text
                                         fontSize:hit.fontSize
                                            color:hit.color
                                       anchorBase:hit.rect.origin];
                    [self refreshPreview];
                    [self setNeedsDisplay:YES];
                    return;
                }
                self.drag = FastyDragAnnotationMove;
                self.dragStartAnnotation = [hit copyAnnotation];
                [self setNeedsDisplay:YES];
                return;
            }
        }
        // 4) 点击空白区域：清空标注选中
        if (self.selectedAnnotation) {
            self.selectedAnnotation = nil;
            [self setNeedsDisplay:YES];
        }

        if (style.tool == FastyAnnotToolNone) {
            if (NSPointInRect(local, [self localDisplayRect])) {
                if (event.clickCount >= 2) {
                    if (self.onConfirm) {
                        self.onConfirm();
                    }
                    return;
                }
                self.drag = FastyDragMove;
                self.dragStartSelection = self.session.selection;
                return;
            }
            return;
        }
        if (style.tool == FastyAnnotToolCounter) {
            [self placeCounterAtLocal:local];
            return;
        }
        if (style.tool == FastyAnnotToolText) {
            [self beginTextEditingAtLocal:local];
            return;
        }
        // 绘制类工具
        NSRect hole = [self localDisplayRect];
        if (!NSPointInRect(local, NSInsetRect(hole, -8, -8))) {
            return;
        }
        self.drag = FastyDragDraw;
        self.anchor = local;
        self.draft = [self newAnnotationForTool:style.tool atLocal:local];
        return;
    }

    // 选择阶段：按下即认领「选区所在屏」。
    self.session.selectionScreen = (NSInteger)self.screenIndex;
    self.loggedDragHole = NO;
    self.loggedWindowHover = NO;
    self.phase = FastyCanvasPressing;
    self.anchor = local;
    self.dragRect = NSZeroRect;
    if (!self.armed) {
        FastyCaptureLog(@"静默期内按下：等拖拽确认（纯单击仍会被忽略）");
        return;
    }
    // 按下瞬间也重算一次命中：单击选窗不依赖「先移动鼠标再点」
    [self updateHoveredWindowAtLocal:local];
    // 按下瞬间收掉吸附描边：焦点交给鼠标开始操作的地方（单击仍按它选窗）
    self.highlightSuppressed = YES;
    [self setNeedsDisplay:YES];
}

- (void)mouseDragged:(NSEvent *)event {
    NSPoint local = [self convertPoint:event.locationInWindow fromView:nil];
    switch (self.drag) {
        case FastyDragMove:
            [self moveSelectionByLocalDelta:NSMakePoint(local.x - self.dragStart.x, local.y - self.dragStart.y)];
            [self syncToolbar];
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        case FastyDragResize:
            [self applyResizeToLocal:local];
            [self syncToolbar];
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        case FastyDragAnnotationMove: {
            if (!self.selectedAnnotation || !self.dragStartAnnotation) {
                return;
            }
            CGFloat zoom = [self effectiveZoom];
            CGFloat dx = (local.x - self.dragStart.x) / zoom;
            CGFloat dy = (local.y - self.dragStart.y) / zoom;
            if (!self.hasPushedUndoForStyleAdjustment && (fabs(dx) > 1.0 || fabs(dy) > 1.0)) {
                [self pushUndo];
                self.hasPushedUndoForStyleAdjustment = YES;
            }
            FastyAnnotation *copy = [self.dragStartAnnotation copyAnnotation];
            [copy translateByDelta:NSMakePoint(dx, dy)];
            [self replaceAnnotation:self.selectedAnnotation with:copy];
            self.selectedAnnotation = copy;
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        }
        case FastyDragAnnotationResize: {
            if (!self.selectedAnnotation || !self.dragStartAnnotation || self.activeAnnotHandle == FastyAnnotHandleNone) {
                return;
            }
            if (!self.hasPushedUndoForStyleAdjustment) {
                [self pushUndo];
                self.hasPushedUndoForStyleAdjustment = YES;
            }
            NSPoint basePt = [self basePointFromLocal:local];
            BOOL lockAspect = (event.modifierFlags & NSEventModifierFlagShift) != 0;
            FastyAnnotation *copy = [self.dragStartAnnotation copyAnnotation];
            [copy resizeWithHandle:self.activeAnnotHandle toPoint:basePt lockAspect:lockAspect];
            [self replaceAnnotation:self.selectedAnnotation with:copy];
            self.selectedAnnotation = copy;
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        }
        case FastyDragCrop: {
            NSRect rect = [self normalizeRectFrom:self.anchor to:local square:NO];
            NSRect hole = [self localDisplayRect];
            rect = NSIntersectionRect(rect, hole);
            if (rect.size.width >= 2 && rect.size.height >= 2) {
                NSPoint baseOrigin = [self basePointFromLocal:rect.origin];
                NSPoint baseEnd = [self basePointFromLocal:NSMakePoint(NSMaxX(rect), NSMaxY(rect))];
                self.cropDraft.rect = NSMakeRect(baseOrigin.x, baseOrigin.y,
                                                 baseEnd.x - baseOrigin.x, baseEnd.y - baseOrigin.y);
            }
            [self setNeedsDisplay:YES];
            return;
        }
        case FastyDragDraw:
            [self updateDraftToLocal:local];
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        case FastyDragNone:
            break;
    }

    if (self.phase == FastyCanvasPressing) {
        CGFloat dx = local.x - self.anchor.x;
        CGFloat dy = local.y - self.anchor.y;
        if (sqrt(dx * dx + dy * dy) < kFastyDragActivation) {
            return;
        }
        if (self.session.windowOnly) {
            return; // 窗口专选模式不拖自由选区（对齐 jietu）
        }
        // 拖拽即视为有效输入：静默期只用来吞掉杂散单击，不该吞掉明确的框选
        if (!self.armed) {
            self.armed = YES;
            FastyCaptureLog(@"静默期内检测到拖拽，立刻接管框选");
        }
        self.phase = FastyCanvasSelecting;
    }
    if (self.phase == FastyCanvasSelecting) {
        self.dragRect = [self normalizeRectFrom:self.anchor
                                             to:local
                                         square:(event.modifierFlags & NSEventModifierFlagShift) != 0];
        [self setNeedsDisplay:YES];
    }
}

- (void)mouseUp:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    NSPoint local = [self convertPoint:event.locationInWindow fromView:nil];
    FastyCanvasDrag drag = self.drag;
    self.drag = FastyDragNone;
    self.activeHandle = FastyHandleNone;

    if (drag == FastyDragAnnotationMove || drag == FastyDragAnnotationResize) {
        self.activeAnnotHandle = FastyAnnotHandleNone;
        self.dragStartAnnotation = nil;
        self.hasPushedUndoForStyleAdjustment = NO;
        [self refreshPreview];
        [self setNeedsDisplay:YES];
        return;
    }
    if (drag == FastyDragMove || drag == FastyDragResize) {
        [self syncToolbar];
        return;
    }
    if (drag == FastyDragCrop) {
        if (![self.cropDraft isMeaningful]) {
            self.cropDraft = nil;
        }
        [self setNeedsDisplay:YES];
        return;
    }
    if (drag == FastyDragDraw) {
        [self updateDraftToLocal:local];
        [self commitDraft];
        return;
    }

    if (self.phase == FastyCanvasSelecting) {
        NSRect rect = self.dragRect;
        self.phase = FastyCanvasIdle;
        self.dragRect = NSZeroRect;
        self.highlightSuppressed = NO;
        if (rect.size.width >= kFastyMinSelection && rect.size.height >= kFastyMinSelection) {
            [self settleWithLocalRect:rect];
            return;
        }
        [self setNeedsDisplay:YES];
        return;
    }

    if (self.phase == FastyCanvasPressing) {
        self.phase = FastyCanvasIdle;
        self.highlightSuppressed = NO;
        [self mouseMoved:event];
        if (self.hoverWindow) {
            NSRect local2 = [self localRectForWindow:self.hoverWindow];
            if (local2.size.width >= kFastyMinSelection && local2.size.height >= kFastyMinSelection) {
                [self settleWithLocalRect:local2];
                return;
            }
        } else if (self.session.windowOnly) {
            // 窗口模式点了但没命中：日志里给出坐标与枚举数量，便于定位是枚举问题还是命中问题
            NSPoint cocoa = [self cocoaPointFromLocal:local];
            FastyCaptureLog(@"窗口模式：点击 (%.0f,%.0f) 未命中窗口（枚举 %lu 个）",
                            cocoa.x, cocoa.y, (unsigned long)self.windows.count);
        }
        [self setNeedsDisplay:YES];
    }
}

- (void)settleWithLocalRect:(NSRect)local {
    [self applySelectionLocalRect:local];
    self.session.selectionScreen = (NSInteger)self.screenIndex;
    self.hoverWindow = nil;
    [self enterAnnotating];
}

- (void)rightMouseDown:(NSEvent *)event {
    (void)event;
    if (!self.armed) {
        return;
    }
    if (self.cropDraft) {
        [self cancelCrop];
        return;
    }
    if (self.onCancel) {
        self.onCancel();
    }
}

- (void)scrollWheel:(NSEvent *)event {
    if (!self.annotating) {
        [super scrollWheel:event];
        return;
    }
    // 触控板是精确增量，鼠标滚轮是大步进；两者都给一个合适的灵敏度
    CGFloat delta = event.hasPreciseScrollingDeltas
        ? event.scrollingDeltaY * 0.005
        : event.deltaY * 0.05;
    if (fabs(delta) < 0.0001) {
        return;
    }
    CGFloat factor = MAX(0.2, MIN(5.0, 1.0 + delta));
    [self zoomBy:factor atLocal:[self convertPoint:event.locationInWindow fromView:nil]];
}

- (void)magnifyWithEvent:(NSEvent *)event {
    if (!self.annotating) {
        [super magnifyWithEvent:event];
        return;
    }
    CGFloat factor = 1.0 + event.magnification;
    if (factor <= 0.01) {
        return;
    }
    [self zoomBy:factor atLocal:[self convertPoint:event.locationInWindow fromView:nil]];
}

- (void)keyDown:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    NSEventModifierFlags flags = event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask;
    BOOL command = (flags & NSEventModifierFlagCommand) != 0;
    BOOL shift = (flags & NSEventModifierFlagShift) != 0;
    switch (event.keyCode) {
        case 53: // Esc
            if (self.cropDraft) {
                [self cancelCrop];
            } else if (self.textField) {
                [self.window makeFirstResponder:self];
            } else if (self.selectedAnnotation) {
                self.selectedAnnotation = nil;
                [self setNeedsDisplay:YES];
            } else if (self.onCancel) {
                self.onCancel();
            }
            return;
        case 36: // Return
        case 76: // Enter
            if (self.textField) {
                [self.window makeFirstResponder:self];
                return;
            }
            if (self.cropDraft) {
                [self applyCrop];
                return;
            }
            if (self.onConfirm) {
                self.onConfirm();
            }
            return;
        case 51: // Delete
        case 117: { // Forward delete
            if (self.textField) {
                [super keyDown:event];
                return;
            }
            if (self.selectedAnnotation) {
                [self pushUndo];
                [self.session.annotations removeObject:self.selectedAnnotation];
                self.selectedAnnotation = nil;
                [self refreshPreview];
                [self setNeedsDisplay:YES];
                return;
            }
            if (self.annotating && self.session.annotations.count) {
                [self pushUndo];
                [self.session.annotations removeLastObject];
                [self refreshPreview];
                [self setNeedsDisplay:YES];
            }
            return;
        }
        case 123: case 124: case 125: case 126: { // 方向键微调选区 / 选中标注
            if (!self.annotating || ![self ownsSelection]) {
                return;
            }
            if (self.textField) {
                [super keyDown:event];
                return;
            }
            CGFloat step = shift ? 10.0 : 1.0;
            CGFloat dx = event.keyCode == 123 ? -step : (event.keyCode == 124 ? step : 0);
            CGFloat dy = event.keyCode == 125 ? -step : (event.keyCode == 126 ? step : 0);
            if (self.selectedAnnotation) {
                [self pushUndo];
                CGFloat zoom = [self effectiveZoom];
                [self.selectedAnnotation translateByDelta:NSMakePoint(dx / zoom, dy / zoom)];
                [self refreshPreview];
                [self setNeedsDisplay:YES];
                return;
            }
            self.dragStartSelection = self.session.selection;
            [self moveSelectionByLocalDelta:NSMakePoint(dx, dy)];
            [self syncToolbar];
            [self refreshPreview];
            [self setNeedsDisplay:YES];
            return;
        }
        default:
            break;
    }

    if (command) {
        NSString *characters = event.charactersIgnoringModifiers.lowercaseString;
        if ([characters isEqualToString:@"z"]) {
            if (flags & NSEventModifierFlagShift) {
                [self redo];
            } else {
                [self undo];
            }
            return;
        }
        if ([characters isEqualToString:@"y"]) {
            [self redo];
            return;
        }
        if ([characters isEqualToString:@"s"]) {
            if (self.onSave) {
                self.onSave();
            }
            return;
        }
        if ([characters isEqualToString:@"d"]) {
            if (self.onPin) {
                self.onPin();
            }
            return;
        }
        if ([characters isEqualToString:@"w"]) {
            if (self.onCancel) {
                self.onCancel();
            }
            return;
        }
        if ([characters isEqualToString:@"c"]) {
            [self copyComposedToPasteboard];
            if (self.onConfirm) {
                self.onConfirm();
            }
            return;
        }
        if ([characters isEqualToString:@"0"]) {
            [self resetZoom];
            return;
        }
    }

    // 单键切换标注工具（无修饰键且不在文字编辑中）
    if (flags == 0 && !self.textField && self.annotating) {
        NSString *chars = event.charactersIgnoringModifiers.lowercaseString;
        if (chars.length == 1) {
            unichar ch = [chars characterAtIndex:0];
            FastyAnnotTool targetTool = FastyAnnotToolNone;
            BOOL matched = YES;
            switch (ch) {
                case 'r': targetTool = FastyAnnotToolRectangle; break;
                case 'o': targetTool = FastyAnnotToolEllipse; break;
                case 'a': targetTool = FastyAnnotToolArrow; break;
                case 'l': targetTool = FastyAnnotToolLine; break;
                case 'p': targetTool = FastyAnnotToolPen; break;
                case 'h': targetTool = FastyAnnotToolHighlight; break;
                case 'm': targetTool = FastyAnnotToolPixelate; break;
                case 'b': targetTool = FastyAnnotToolBlur; break;
                case 't': targetTool = FastyAnnotToolText; break;
                case 'n': targetTool = FastyAnnotToolCounter; break;
                case 'e': targetTool = FastyAnnotToolEraser; break;
                case 'c': targetTool = FastyAnnotToolCrop; break;
                case 'v': targetTool = FastyAnnotToolNone; break;
                default: matched = NO; break;
            }
            if (matched) {
                if (self.toolbar) {
                    [self.toolbar selectTool:targetTool];
                } else {
                    [FastyAnnotStyle shared].tool = targetTool;
                }
                return;
            }
        }
    }

    [super keyDown:event];
}

- (void)resetZoom {
    self.zoom = 1.0;
    self.zoomOffset = NSZeroPoint;
    [self syncToolbar];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

#pragma mark 标注草稿

- (FastyAnnotation *)newAnnotationForTool:(FastyAnnotTool)tool atLocal:(NSPoint)local {
    FastyAnnotStyle *style = [FastyAnnotStyle shared];
    NSPoint base = [self basePointFromLocal:local];
    FastyAnnotation *annotation = [FastyAnnotation new];
    annotation.tool = tool;
    annotation.color = [style activeColor];
    annotation.lineWidth = [style lineWidthForTool:tool];
    annotation.fill = style.fill;
    annotation.arrowStyle = style.arrowStyle;
    annotation.roundedCorner = style.rectRounded;
    annotation.fontSize = style.fontSize;
    annotation.textStroke = style.textStroke;
    annotation.aux = tool == FastyAnnotToolPixelate ? style.mosaicBlock
        : (tool == FastyAnnotToolBlur ? style.blurRadius : style.eraserSize);
    annotation.start = base;
    annotation.end = base;
    annotation.points = @[[NSValue valueWithPoint:base]];
    return annotation;
}

- (void)updateDraftToLocal:(NSPoint)local {
    if (!self.draft) {
        return;
    }
    NSPoint base = [self basePointFromLocal:local];
    switch (self.draft.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur: {
            NSPoint start = self.draft.start;
            self.draft.rect = NSMakeRect(MIN(start.x, base.x), MIN(start.y, base.y),
                                         fabs(base.x - start.x), fabs(base.y - start.y));
            break;
        }
        case FastyAnnotToolLine:
        case FastyAnnotToolArrow:
            self.draft.end = base;
            break;
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight:
        case FastyAnnotToolEraser: {
            NSValue *lastVal = self.draft.points.lastObject;
            if (!lastVal || hypot(base.x - lastVal.pointValue.x, base.y - lastVal.pointValue.y) >= 0.5) {
                NSMutableArray<NSValue *> *points = [self.draft.points mutableCopy];
                [points addObject:[NSValue valueWithPoint:base]];
                self.draft.points = points;
            }
            break;
        }
        default:
            break;
    }
}

- (void)commitDraft {
    FastyAnnotation *draft = self.draft;
    self.draft = nil;
    if (!draft || ![draft isMeaningful]) {
        [self refreshPreview];
        [self setNeedsDisplay:YES];
        return;
    }
    [self pushUndo];
    [self.session.annotations addObject:draft];
    if (draft.tool == FastyAnnotToolCounter) {
        self.session.nextCounter = MAX(self.session.nextCounter, draft.counterValue + 1);
    }
    self.selectedAnnotation = draft;
    [self syncToolbarToAnnotation:draft];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

- (void)placeCounterAtLocal:(NSPoint)local {
    NSPoint base = [self basePointFromLocal:local];
    FastyAnnotation *annotation = [self newAnnotationForTool:FastyAnnotToolCounter atLocal:local];
    annotation.counterValue = self.session.nextCounter;
    annotation.rect = NSMakeRect(base.x, base.y, 0, 0);
    [self pushUndo];
    [self.session.annotations addObject:annotation];
    self.session.nextCounter += 1;
    self.selectedAnnotation = annotation;
    [self syncToolbarToAnnotation:annotation];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

#pragma mark 文字

- (void)beginTextEditingAtLocal:(NSPoint)local
               withExistingText:(NSString *)existingText
                       fontSize:(CGFloat)fontSize
                          color:(NSColor *)color
                     anchorBase:(NSPoint)anchorBase {
    [self commitTextEditing];
    if (fontSize < 10) {
        fontSize = [FastyAnnotStyle shared].fontSize;
    }
    if (!color) {
        color = [[FastyAnnotStyle shared] activeColor];
    }
    NSTextField *field = [[NSTextField alloc] initWithFrame:NSMakeRect(local.x, local.y - fontSize * 0.8,
                                                                      MAX(140.0, fontSize * 8), fontSize * 1.6)];
    field.font = [NSFont systemFontOfSize:fontSize weight:NSFontWeightSemibold];
    field.textColor = color;
    field.drawsBackground = YES;
    field.backgroundColor = [NSColor colorWithWhite:0 alpha:0.28];
    field.bezeled = NO;
    field.focusRingType = NSFocusRingTypeNone;
    field.placeholderString = @"输入文字";
    if (existingText.length) {
        field.stringValue = existingText;
    }
    field.delegate = self;
    self.textField = field;
    self.textAnchorBase = anchorBase;
    [self addSubview:field];
    [self.window makeFirstResponder:field];
    if (existingText.length) {
        [field selectText:nil];
    }
}

- (void)beginTextEditingAtLocal:(NSPoint)local {
    [self beginTextEditingAtLocal:local
                 withExistingText:nil
                         fontSize:[FastyAnnotStyle shared].fontSize
                            color:[[FastyAnnotStyle shared] activeColor]
                       anchorBase:[self basePointFromLocal:local]];
}

- (void)commitTextEditing {
    NSTextField *field = self.textField;
    if (!field) {
        return;
    }
    self.textField = nil;
    NSString *text = field.stringValue;
    [field removeFromSuperview];
    FastyAnnotation *editingAnnot = self.editingTextAnnotation;
    self.editingTextAnnotation = nil;

    if (!text.length) {
        if (editingAnnot) {
            [self pushUndo];
            [self refreshPreview];
            [self setNeedsDisplay:YES];
        }
        return;
    }
    FastyAnnotStyle *style = [FastyAnnotStyle shared];
    NSDictionary *attrs = @{NSFontAttributeName : [NSFont systemFontOfSize:style.fontSize
                                                                   weight:NSFontWeightSemibold]};
    NSSize size = [text sizeWithAttributes:attrs];
    FastyAnnotation *annotation = editingAnnot ?: [FastyAnnotation new];
    annotation.tool = FastyAnnotToolText;
    annotation.text = text;
    annotation.fontSize = style.fontSize;
    annotation.color = [style activeColor];
    annotation.textStroke = style.textStroke;
    annotation.rect = NSMakeRect(self.textAnchorBase.x, self.textAnchorBase.y,
                                 MAX(1.0, size.width), MAX(1.0, size.height));
    [self pushUndo];
    [self.session.annotations addObject:annotation];
    self.selectedAnnotation = annotation;
    [self syncToolbarToAnnotation:annotation];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

- (void)controlTextDidEndEditing:(NSNotification *)notification {
    NSTextField *field = notification.object;
    NSInteger movement = [notification.userInfo[@"NSTextMovement"] integerValue];
    if (movement == NSCancelTextMovement) {
        self.textField = nil;
        [field removeFromSuperview];
        if (self.editingTextAnnotation) {
            [self.session.annotations addObject:self.editingTextAnnotation];
            self.selectedAnnotation = self.editingTextAnnotation;
            self.editingTextAnnotation = nil;
            [self refreshPreview];
            [self setNeedsDisplay:YES];
        }
        return;
    }
    [self commitTextEditing];
    [self.window makeFirstResponder:self];
}

#pragma mark 撤销 / 重做

- (NSArray *)snapshotState {
    NSMutableArray<FastyAnnotation *> *copies = [NSMutableArray array];
    for (FastyAnnotation *annotation in self.session.annotations) {
        [copies addObject:[annotation copyAnnotation]];
    }
    return @[copies, [NSValue valueWithRect:self.session.selection],
             @(self.session.selectionScreen), @(self.session.nextCounter)];
}

- (void)restoreState:(NSArray *)state {
    NSMutableArray<FastyAnnotation *> *copies = [NSMutableArray array];
    for (FastyAnnotation *annotation in state[0]) {
        [copies addObject:[annotation copyAnnotation]];
    }
    self.session.annotations = copies;
    self.session.selection = [state[1] rectValue];
    self.session.selectionScreen = [state[2] integerValue];
    self.session.nextCounter = [state[3] integerValue];
    self.selectedAnnotation = nil;
}

- (void)pushUndo {
    [self.session.undoStack addObject:[self snapshotState]];
    if (self.session.undoStack.count > kFastyUndoLimit) {
        [self.session.undoStack removeObjectAtIndex:0];
    }
    [self.session.redoStack removeAllObjects];
    [self syncToolbar];
}

- (void)undo {
    if (!self.session.undoStack.count) {
        return;
    }
    NSArray *state = [self.session.undoStack lastObject];
    [self.session.undoStack removeLastObject];
    [self.session.redoStack addObject:[self snapshotState]];
    [self restoreState:state];
    [self afterHistoryChange];
}

- (void)redo {
    if (!self.session.redoStack.count) {
        return;
    }
    NSArray *state = [self.session.redoStack lastObject];
    [self.session.redoStack removeLastObject];
    [self.session.undoStack addObject:[self snapshotState]];
    [self restoreState:state];
    [self afterHistoryChange];
}

- (void)afterHistoryChange {
    [self syncToolbar];
    [self refreshPreview];
    [self setNeedsDisplay:YES];
}

#pragma mark 裁剪

- (void)applyCrop {
    if (!self.cropDraft || ![self.cropDraft isMeaningful]) {
        return;
    }
    NSRect crop = NSIntersectionRect(self.cropDraft.rect,
                                     NSMakeRect(0, 0, self.session.selection.size.width,
                                                self.session.selection.size.height));
    if (crop.size.width < 8 || crop.size.height < 8) {
        return;
    }
    [self pushUndo];
    // 标注随裁剪平移，保持在画面上的相对位置
    for (FastyAnnotation *annotation in self.session.annotations) {
        annotation.rect = NSMakeRect(annotation.rect.origin.x - crop.origin.x,
                                     annotation.rect.origin.y - crop.origin.y,
                                     annotation.rect.size.width, annotation.rect.size.height);
        annotation.start = NSMakePoint(annotation.start.x - crop.origin.x, annotation.start.y - crop.origin.y);
        annotation.end = NSMakePoint(annotation.end.x - crop.origin.x, annotation.end.y - crop.origin.y);
        NSMutableArray<NSValue *> *points = [NSMutableArray array];
        for (NSValue *value in annotation.points) {
            NSPoint p = value.pointValue;
            [points addObject:[NSValue valueWithPoint:NSMakePoint(p.x - crop.origin.x, p.y - crop.origin.y)]];
        }
        annotation.points = points;
    }
    NSRect selection = self.session.selection;
    self.session.selection = NSMakeRect(selection.origin.x + crop.origin.x,
                                        selection.origin.y + crop.origin.y,
                                        crop.size.width, crop.size.height);
    self.cropDraft = nil;
    [FastyAnnotStyle shared].tool = FastyAnnotToolNone;
    [self afterHistoryChange];
}

- (void)cancelCrop {
    self.cropDraft = nil;
    [FastyAnnotStyle shared].tool = FastyAnnotToolNone;
    [self syncToolbar];
    [self setNeedsDisplay:YES];
}

#pragma mark 预览

- (void)refreshPreview {
    if (self.previewImage) {
        CGImageRelease(self.previewImage);
        self.previewImage = NULL;
    }
    self.previewRect = NSZeroRect;
    if (!self.annotating || ![self ownsSelection]) {
        return;
    }
    NSRect hole = [self localDisplayRect];
    NSMutableArray<FastyAnnotation *> *list = [self.session.annotations mutableCopy];
    if (self.draft && [self.draft isMeaningful] && self.draft.tool != FastyAnnotToolCrop) {
        [list addObject:self.draft];
    }
    if (!list.count || hole.size.width < 1 || hole.size.height < 1) {
        return;
    }
    CGImageRef base = [self.session baseImage];
    if (!base) {
        return;
    }
    CGFloat scale = [self.screenEntry scale];
    // 放大后按显示区实际像素渲染（上限抬高），否则放大看到的是被拉伸的糊图
    CGFloat budget = self.zoom > 1.01 ? kFastyPreviewZoomedMaxPixels : kFastyPreviewMaxPixels;
    CGFloat cap = budget / MAX(MAX(hole.size.width, hole.size.height), 1.0);
    CGFloat previewScale = MAX(0.35, MIN(scale, cap));
    CGSize pixels = CGSizeMake(MAX(1.0, round(hole.size.width * previewScale)),
                               MAX(1.0, round(hole.size.height * previewScale)));
    // 预览只渲染透明标注层，静帧底图由 drawRect 提供：拖拽时不必重采样底图。
    CGImageRef layer = FastyAnnotRender(base, list, hole.size, pixels, NO);
    CGImageRelease(base);
    if (!layer) {
        return;
    }
    self.previewImage = layer;
    self.previewRect = hole;
}

#pragma mark 进入标注

- (void)enterAnnotating {
    if (self.annotating || !FastySessionHasContent(self.session) || ![self ownsSelection]) {
        return;
    }
    self.annotating = YES;
    // 工具与样式是跨会话记忆的，但「裁剪」这类上下文相关的工具不能带进新会话
    [FastyAnnotStyle shared].tool = FastyAnnotToolNone;
    self.session.selectionScreen = (NSInteger)self.screenIndex;
    [self.session.annotations removeAllObjects];
    [self.session.undoStack removeAllObjects];
    [self.session.redoStack removeAllObjects];
    self.toolbar.allowsCrop = self.session.allowsCrop;
    self.zoom = 1.0;
    self.zoomOffset = NSZeroPoint;
    [self.toolbar showAnchoredTo:[self globalDisplayRect]];
    [self syncToolbar];
    [self refreshPreview];
    [self.window makeFirstResponder:self];
    [self.window invalidateCursorRectsForView:self];
    [self setNeedsDisplay:YES];
}

- (void)syncToolbar {
    [self.toolbar setCanUndo:self.session.undoStack.count > 0
                     canRedo:self.session.redoStack.count > 0];
    if (self.annotating && [self ownsSelection]) {
        [self.toolbar repositionAnchoredTo:[self globalDisplayRect]];
    }
}

- (void)armAfterDelay:(BOOL)enterAnnotating {
    self.armed = NO;
    __weak typeof(self) weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kFastyArmDelay * NSEC_PER_SEC)),
                   dispatch_get_main_queue(), ^{
        FastyCaptureCanvasView *strong = weakSelf;
        if (!strong) {
            return;
        }
        strong.armed = YES;
        if (strong.session.windowOnly) {
            FastyCaptureLog(@"窗口模式就绪：可吸附窗口 %lu 个", (unsigned long)strong.windows.count);
        }
        [strong.window invalidateCursorRectsForView:strong];
        // 武装瞬间先按当前全局指针位置算一次悬停：用户不动鼠标也能在首帧看到窗口高亮
        NSPoint screenMouse = [NSEvent mouseLocation];
        NSRect screenFrame = strong.screenEntry.frame;
        if (NSPointInRect(screenMouse, screenFrame)) {
            NSPoint local = NSMakePoint(screenMouse.x - screenFrame.origin.x,
                                        screenMouse.y - screenFrame.origin.y);
            [strong updateHoveredWindowAtLocal:local];
        }
        if (enterAnnotating) {
            [strong enterAnnotating];
        }
        [strong setNeedsDisplay:YES];
    });
}

/// Cmd+C：把当前成图放进系统剪贴板。
- (void)copyComposedToPasteboard {
    CGImageRef composed = FastyComposeSessionImage(self.session);
    if (!composed) {
        return;
    }
    NSImage *image = [[NSImage alloc] initWithCGImage:composed
                                                 size:NSMakeSize(CGImageGetWidth(composed),
                                                                 CGImageGetHeight(composed))];
    CGImageRelease(composed);
    NSPasteboard *pasteboard = NSPasteboard.generalPasteboard;
    [pasteboard clearContents];
    [pasteboard writeObjects:@[image]];
}

@end

#pragma mark - 遮罩面板

@interface FastyCapturePanel : NSPanel
@end

@implementation FastyCapturePanel
- (BOOL)canBecomeKeyWindow {
    return YES;
}
- (BOOL)canBecomeMainWindow {
    return NO;
}
@end

#pragma mark - 运行循环

/// 同一时刻只允许一个遮罩。
static BOOL gOverlayRunning = NO;

int FastyRunCaptureOverlay(FastyCaptureSession *session, BOOL startAnnotating) {
    if (gOverlayRunning) {
        return 2;
    }
    gOverlayRunning = YES;
    __block int result = 2;
    __block BOOL settled = NO;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);

    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            NSRunningApplication *previousApp = NSWorkspace.sharedWorkspace.frontmostApplication;
            CGFloat primaryHeight = NSScreen.screens.firstObject.frame.size.height;
            NSArray<FastyWindowHit *> *windows = FastyEnumerateWindows(getpid());

            NSMutableArray<FastyCapturePanel *> *panels = [NSMutableArray array];
            NSMutableArray<FastyCaptureCanvasView *> *canvases = [NSMutableArray array];
            __block id globalEscMonitor = nil;
            NSScreen *toolbarScreen = nil;
            for (FastyCaptureScreen *entry in session.screens) {
                if (entry.screen) {
                    toolbarScreen = entry.screen;
                    break;
                }
            }
            FastyInlineToolbar *toolbar = [[FastyInlineToolbar alloc] initWithScreen:toolbarScreen];
            toolbar.allowsCrop = session.allowsCrop;

            // 确认 / 保存 / 钉图三个终结点：都在这里收口，画布与工具栏共用。
            __block void (^performConfirm)(BOOL pin) = nil;
            __block void (^performSave)(void) = nil;
            __block FastyCaptureCanvasView * (^activeCanvas)(void) = nil;

            void (^teardown)(void) = ^{
                if (globalEscMonitor) {
                    [NSEvent removeMonitor:globalEscMonitor];
                    globalEscMonitor = nil;
                }
                [toolbar hide];
                for (FastyCaptureCanvasView *canvas in canvases) {
                    [canvas commitTextEditing];
                }
                for (FastyCapturePanel *panel in panels) {
                    panel.alphaValue = 0;
                    [panel orderOut:nil];
                }
                [panels removeAllObjects];
                [canvases removeAllObjects];
                [[NSCursor arrowCursor] set];
                if (previousApp && !previousApp.isTerminated) {
                    [previousApp activateWithOptions:NSApplicationActivateIgnoringOtherApps];
                }
                gOverlayRunning = NO;
            };
            void (^settle)(int) = ^(int status) {
                if (settled) {
                    return;
                }
                settled = YES;
                result = status;
                teardown();
                dispatch_semaphore_signal(done);
            };

            for (NSUInteger i = 0; i < session.screens.count; i++) {
                FastyCaptureScreen *entry = session.screens[i];
                NSRect frame = entry.frame;
                // 非激活 Panel：不抢前台焦点。frame 必须在建好后再 setFrame，
                // 否则缩放 / 副屏上 AppKit 会把原点乘 backingScale 跑到屏幕外（jietu 同款坑）。
                FastyCapturePanel *panel = [[FastyCapturePanel alloc]
                    initWithContentRect:NSMakeRect(0, 0, frame.size.width, frame.size.height)
                              styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                                backing:NSBackingStoreBuffered
                                  defer:NO
                                 screen:entry.screen];
                [panel setFrame:frame display:NO];
                panel.opaque = session.dimsBackdrop;
                panel.backgroundColor = session.dimsBackdrop ? NSColor.blackColor : NSColor.clearColor;
                panel.hasShadow = NO;
                panel.level = CGShieldingWindowLevel();
                panel.hidesOnDeactivate = NO;
                panel.acceptsMouseMovedEvents = YES;
                panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces
                    | NSWindowCollectionBehaviorFullScreenAuxiliary
                    | NSWindowCollectionBehaviorStationary;
                panel.releasedWhenClosed = NO;
                panel.ignoresMouseEvents = NO;
                panel.animationBehavior = NSWindowAnimationBehaviorNone;
                if (entry.screen.colorSpace) {
                    panel.colorSpace = entry.screen.colorSpace;
                }

                FastyCaptureCanvasView *canvas = [[FastyCaptureCanvasView alloc]
                    initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
                canvas.session = session;
                canvas.screenEntry = entry;
                canvas.screenIndex = i;
                canvas.primaryHeight = primaryHeight;
                canvas.windows = windows;
                canvas.toolbar = toolbar;
                canvas.onCancel = ^{ settle(1); };
                canvas.onConfirm = ^{ if (performConfirm) { performConfirm(NO); } };
                canvas.onSave = ^{ if (performSave) { performSave(); } };
                canvas.onPin = ^{ if (performConfirm) { performConfirm(YES); } };
                panel.contentView = canvas;
                [panels addObject:panel];
                [canvases addObject:canvas];
            }

            activeCanvas = ^FastyCaptureCanvasView *{
                for (FastyCaptureCanvasView *canvas in canvases) {
                    if (canvas.annotating) {
                        return canvas;
                    }
                }
                return canvases.firstObject;
            };

            performConfirm = ^(BOOL pin) {
                FastyCaptureCanvasView *canvas = activeCanvas();
                [canvas commitTextEditing];
                if (!FastySessionHasContent(session)) {
                    settle(1);
                    return;
                }
                CGImageRef composed = FastyComposeAndWriteSession(session);
                if (!composed) {
                    FastyCaptureLog(@"合成失败，放弃本次交付");
                    settle(2);
                    return;
                }
                NSString *path = session.outputPath;
                // 收缩为成图：浮窗卡片再进来就是在这一版上继续编辑。
                FastyShrinkSessionToImage(session, composed);
                CGImageRelease(composed);
                if (pin && session.callback) {
                    session.callback(session.identifier.UTF8String, "pin",
                                     path ? path.UTF8String : NULL);
                }
                settle(0);
            };

            performSave = ^{
                FastyCaptureCanvasView *canvas = activeCanvas();
                [canvas commitTextEditing];
                CGImageRef composed = FastyComposeSessionImage(session);
                if (!composed) {
                    return;
                }
                NSSavePanel *save = [NSSavePanel savePanel];
                save.nameFieldStringValue = session.outputPath.lastPathComponent ?: @"screenshot.png";
                // 系统面板必须压在遮罩之上，先把遮罩收起来
                for (FastyCapturePanel *panel in panels) {
                    [panel orderOut:nil];
                }
                [toolbar hide];
                NSInteger response = [save runModal];
                for (FastyCapturePanel *panel in panels) {
                    [panel orderFrontRegardless];
                }
                [toolbar repositionAnchoredTo:session.selection];
                if (response == NSModalResponseOK && save.URL) {
                    if (FastyWriteCGImagePNG(composed, save.URL.path)) {
                        FastyCaptureLog(@"另存完成：%@", save.URL.path);
                        if (session.callback) {
                            session.callback(session.identifier.UTF8String, "saved",
                                             save.URL.path.UTF8String);
                        }
                    }
                }
                CGImageRelease(composed);
            };

            toolbar.onToolChange = ^(FastyAnnotTool tool) {
                (void)tool;
                for (FastyCaptureCanvasView *canvas in canvases) {
                    [canvas.window invalidateCursorRectsForView:canvas];
                    [canvas refreshPreview];
                    [canvas setNeedsDisplay:YES];
                }
            };
            toolbar.onStyleChange = ^{
                FastyCaptureCanvasView *canvas = activeCanvas();
                [canvas applyCurrentStyleToSelectedAnnotation];
                [canvas refreshPreview];
                [canvas setNeedsDisplay:YES];
            };
            toolbar.onUndo = ^{ [activeCanvas() undo]; };
            toolbar.onRedo = ^{ [activeCanvas() redo]; };
            toolbar.onCropApply = ^{ [activeCanvas() applyCrop]; };
            toolbar.onCropCancel = ^{ [activeCanvas() cancelCrop]; };
            toolbar.onCancel = ^{ settle(1); };
            toolbar.onConfirm = ^{ if (performConfirm) { performConfirm(NO); } };
            toolbar.onSave = ^{ if (performSave) { performSave(); } };
            toolbar.onPin = ^{ if (performConfirm) { performConfirm(YES); } };

            for (FastyCapturePanel *panel in panels) {
                [panel orderFrontRegardless];
                [panel displayIfNeeded];
            }
            // Esc 兜底：应用未拿到前台身份时，键盘事件到不了画布
            globalEscMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                handler:^(NSEvent *event) {
                    if (event.keyCode != 53) {
                        return;
                    }
                    dispatch_async(dispatch_get_main_queue(), ^{ settle(1); });
                }];

            // 键盘与输入法需要前台身份；结束后把原来的前台 App 还回去。
            [NSApp activateIgnoringOtherApps:YES];
            FastyCaptureCanvasView *focus = canvases.firstObject;
            NSInteger wanted = MAX(session.selectionScreen, 0);
            for (FastyCaptureCanvasView *canvas in canvases) {
                if ((NSInteger)canvas.screenIndex == wanted) {
                    focus = canvas;
                    break;
                }
            }
            if (focus) {
                [focus.window makeKeyAndOrderFront:nil];
                [focus.window makeFirstResponder:focus];
            }
            [[NSCursor crosshairCursor] set];

            BOOL annotateOnArm = startAnnotating && focus != nil;
            for (FastyCaptureCanvasView *canvas in canvases) {
                [canvas armAfterDelay:annotateOnArm && canvas == focus];
            }
        }
    });

    long wait = dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 30LL * 60LL * NSEC_PER_SEC));
    if (wait != 0) {
        dispatch_sync(dispatch_get_main_queue(), ^{
            for (NSWindow *window in NSApp.windows) {
                if ([window isKindOfClass:[FastyCapturePanel class]]) {
                    [window orderOut:nil];
                }
            }
            gOverlayRunning = NO;
        });
        return 2;
    }
    return result;
}
