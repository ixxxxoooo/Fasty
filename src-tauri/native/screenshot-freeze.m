// @author ixxxxoooo
// 区域截图冻结框选：多屏静帧覆盖 → 窗口吸附/拖拽框选 → 裁剪
// 交互对齐 jietu：hover 高亮窗口单击选窗、Shift 锁正方形、300ms 输入静默期
#import "screenshot-freeze.h"
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>

static const CGFloat kFastyMinSelectionPts = 6.0;   // 有效选区最小边长（对齐 jietu minimumSide）
static const CGFloat kFastyDragActivation = 4.0;    // 拖拽激活距离：小于此视作单击
static const CGFloat kFastyDimAlpha = 0.45;
static const CGFloat kFastyHitTolerance = 2.0;      // 窗口命中判定外扩（点）
static const NSTimeInterval kFastyArmDelay = 0.3;   // 输入静默期：躲开触发瞬间的杂散点击

typedef NS_ENUM(NSInteger, FastyFreezeResult) {
    FastyFreezeResultConfirmed = 0,
    FastyFreezeResultCancelled = 1,
    FastyFreezeResultFailed = 2,
};

typedef NS_ENUM(NSInteger, FastyFreezePhase) {
    FastyFreezePhaseIdle = 0,     // 仅压暗 + 窗口高亮
    FastyFreezePhasePressing,     // 已按下、未拖过激活距离
    FastyFreezePhaseSelecting,    // 拖拽框选中
};

#pragma mark - 窗口吸附模型

/// 可吸附窗口：CG 全局坐标（原点主屏左上，y 向下），保持 z-order 顺序。
@interface FastyWindowHit : NSObject
@property(nonatomic, assign) CGWindowID windowID;
@property(nonatomic, assign) CGRect cgFrame;
@property(nonatomic, copy) NSString *ownerName;
@property(nonatomic, copy) NSString *title;
- (NSString *)displayName;
@end

@implementation FastyWindowHit
- (NSString *)displayName {
    return self.title.length > 0 ? self.title : self.ownerName;
}
@end

/// 枚举屏幕上可吸附窗口（对齐 jietu WindowHitTester）。
/// 用 CGWindowListCopyWindowInfo 而非 ScreenCaptureKit：前者保证 z-order，吸附命中依赖该顺序。
static NSArray<FastyWindowHit *> *FastyEnumerateWindows(pid_t excludedPID) {
    CGWindowListOption options = kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements;
    CFArrayRef raw = CGWindowListCopyWindowInfo(options, kCGNullWindowID);
    if (!raw) {
        return @[];
    }
    NSMutableArray<FastyWindowHit *> *result = [NSMutableArray array];
    for (NSDictionary *entry in (__bridge NSArray *)raw) {
        NSInteger layer = [entry[(__bridge NSString *)kCGWindowLayer] integerValue];
        CGFloat alpha = [entry[(__bridge NSString *)kCGWindowAlpha] doubleValue];
        pid_t ownerPID = [entry[(__bridge NSString *)kCGWindowOwnerPID] intValue];
        // 只要普通窗口与面板层级，且不是自身进程（冻结面板不能吸附自己）
        if (layer < 0 || layer > 25 || alpha <= 0.01 || ownerPID == excludedPID) {
            continue;
        }
        NSDictionary *bounds = entry[(__bridge NSString *)kCGWindowBounds];
        if (![bounds isKindOfClass:[NSDictionary class]]) {
            continue;
        }
        CGRect frame = CGRectMake(
            [bounds[@"X"] doubleValue],
            [bounds[@"Y"] doubleValue],
            [bounds[@"Width"] doubleValue],
            [bounds[@"Height"] doubleValue]
        );
        // 提示气泡、tooltip 不值得吸附
        if (frame.size.width < 48 || frame.size.height < 48) {
            continue;
        }
        FastyWindowHit *hit = [FastyWindowHit new];
        hit.windowID = (CGWindowID)[entry[(__bridge NSString *)kCGWindowNumber] unsignedIntValue];
        hit.cgFrame = frame;
        hit.ownerName = entry[(__bridge NSString *)kCGWindowOwnerName] ?: @"";
        hit.title = entry[(__bridge NSString *)kCGWindowName] ?: @"";
        [result addObject:hit];
    }
    CFRelease(raw);
    return result;
}

#pragma mark - 坐标换算

/// 单屏捕获产物：屏幕元数据 + 冻结帧。
@interface FastyScreenCapture : NSObject
@property(nonatomic, assign) CGDirectDisplayID displayID;
@property(nonatomic, strong) NSScreen *screen;
@property(nonatomic, assign) NSRect screenFrame; // Cocoa 全局
@property(nonatomic, assign) size_t pixelW;      // backing 像素
@property(nonatomic, assign) size_t pixelH;
@property(nonatomic, assign) CGImageRef image;   // 冻结帧；+1 归 FastyEnumerate 调用方
@end

@implementation FastyScreenCapture
@end

/// CG 全局 → Cocoa 全局。primaryH 为主屏高度（Cocoa 原点在主屏左下、CG 在主屏左上）。
static NSRect FastyRectCGToCocoa(CGRect rect, CGFloat primaryH) {
    return NSMakeRect(rect.origin.x, primaryH - rect.origin.y - rect.size.height,
                      rect.size.width, rect.size.height);
}

/// 命中给定位置最靠前的窗口（列表已按 z-order 排列；tolerance 为命中外扩）。
static FastyWindowHit *FastyFrontmostWindow(NSPoint cocoaGlobal,
                                            NSArray<FastyWindowHit *> *windows,
                                            CGFloat primaryH) {
    for (FastyWindowHit *hit in windows) {
        NSRect frame = FastyRectCGToCocoa(hit.cgFrame, primaryH);
        frame = NSInsetRect(frame, -kFastyHitTolerance, -kFastyHitTolerance);
        if (NSPointInRect(cocoaGlobal, frame)) {
            return hit;
        }
    }
    return nil;
}

#pragma mark - 冻结底图

/// 静帧底图：按屏幕点尺寸登记 HiDPI representation，绘制时关闭插值，避免整屏发虚
@interface FastyFreezeImageView : NSView
@property(nonatomic, strong) NSImage *freezeImage;
@end

@implementation FastyFreezeImageView

- (BOOL)isOpaque {
    return YES;
}

- (void)setFreezeCGImage:(CGImageRef)image pointSize:(NSSize)pointSize {
    if (!image || pointSize.width < 1 || pointSize.height < 1) {
        self.freezeImage = nil;
        return;
    }
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:image];
    // 关键：像素由 CGImage 决定，点尺寸对齐屏幕 frame，形成正确的 2x/3x 表示
    rep.size = pointSize;
    NSImage *img = [[NSImage alloc] initWithSize:pointSize];
    [img addRepresentation:rep];
    self.freezeImage = img;
    [self setNeedsDisplay:YES];
}

- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    if (!self.freezeImage) {
        [[NSColor blackColor] setFill];
        NSRectFill(self.bounds);
        return;
    }
    [self.freezeImage drawInRect:self.bounds
                        fromRect:NSZeroRect
                       operation:NSCompositingOperationCopy
                        fraction:1.0
                  respectFlipped:YES
                           hints:@{NSImageHintInterpolation : @(NSImageInterpolationNone)}];
}

@end

#pragma mark - 框选交互层

static NSCursor *FastyCameraCursor(void) {
    static NSCursor *cursor = nil;
    static dispatch_once_t onceToken;
    dispatch_once(&onceToken, ^{
        NSImage *symbol = nil;
        if (@available(macOS 11.0, *)) {
            NSImageSymbolConfiguration *config =
                [NSImageSymbolConfiguration configurationWithPointSize:18 weight:NSFontWeightRegular];
            symbol = [[NSImage imageWithSystemSymbolName:@"camera.fill" accessibilityDescription:nil]
                imageWithSymbolConfiguration:config];
        }
        if (symbol) {
            NSImage *canvas = [[NSImage alloc] initWithSize:NSMakeSize(24, 24)];
            [canvas lockFocus];
            NSShadow *shadow = [NSShadow new];
            shadow.shadowColor = [NSColor colorWithWhite:0 alpha:0.4];
            shadow.shadowOffset = NSMakeSize(0, -1);
            shadow.shadowBlurRadius = 2;
            [shadow set];
            [[NSColor whiteColor] set];
            [symbol drawInRect:NSMakeRect(2, 2, 20, 20)
                      fromRect:NSZeroRect
                     operation:NSCompositingOperationSourceOver
                      fraction:1.0];
            [canvas unlockFocus];
            cursor = [[NSCursor alloc] initWithImage:canvas hotSpot:NSMakePoint(12, 12)];
        }
        if (!cursor) {
            cursor = [NSCursor arrowCursor];
        }
    });
    return cursor;
}

/// 冻结覆盖层：窗口 hover 高亮、拖拽框选、单击选窗（交互对齐 jietu OverlayCanvasView）。
@interface FastyFreezeView : NSView
@property(nonatomic, assign) FastyFreezePhase phase;
@property(nonatomic, assign) BOOL windowOnly;          // 窗口专选：禁拖框、相机光标
@property(nonatomic, assign) BOOL armed;               // 静默期结束后接收输入
@property(nonatomic, assign) BOOL highlightSuppressed; // 按下瞬间收描边，画面焦点交给鼠标
@property(nonatomic, assign) NSPoint anchor;           // 按下锚点（local）
@property(nonatomic, assign) BOOL dragActivated;
@property(nonatomic, assign) NSRect dragRect;          // 拖拽中的选区（local）
@property(nonatomic, strong) FastyWindowHit *hoverWindow;
@property(nonatomic, copy) NSArray<FastyWindowHit *> *windows;
@property(nonatomic, assign) NSRect screenFrame;       // 所在屏 Cocoa 全局 frame
@property(nonatomic, assign) CGFloat primaryHeight;    // 主屏高度（CG→Cocoa 换算用）
@property(nonatomic, copy) void (^onConfirm)(NSRect cocoaGlobalRect);
@property(nonatomic, copy) void (^onCancel)(void);
@end

@implementation FastyFreezeView

- (BOOL)isOpaque {
    return NO;
}

- (BOOL)acceptsFirstResponder {
    return YES;
}

- (BOOL)acceptsFirstMouse:(NSEvent *)event {
    (void)event;
    return YES;
}

- (instancetype)initWithFrame:(NSRect)frame
                  screenFrame:(NSRect)screenFrame
                      windows:(NSArray<FastyWindowHit *> *)windows
                   windowOnly:(BOOL)windowOnly
                primaryHeight:(CGFloat)primaryHeight {
    self = [super initWithFrame:frame];
    if (self) {
        _screenFrame = screenFrame;
        _windows = windows;
        _windowOnly = windowOnly;
        _primaryHeight = primaryHeight;
        _armed = NO;
        _phase = FastyFreezePhaseIdle;
    }
    return self;
}

- (void)armAfterDelay {
    self.armed = NO;
    __weak typeof(self) weakSelf = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kFastyArmDelay * NSEC_PER_SEC)),
                   dispatch_get_main_queue(), ^{
        __strong typeof(self) strongSelf = weakSelf;
        if (!strongSelf) {
            return;
        }
        strongSelf.armed = YES;
        [strongSelf.window invalidateCursorRectsForView:strongSelf];
    });
}

/// local 点 → Cocoa 全局点
- (NSPoint)cocoaPointFromLocal:(NSPoint)local {
    return NSMakePoint(local.x + self.screenFrame.origin.x, local.y + self.screenFrame.origin.y);
}

/// 窗口 CG frame → 本视图 local rect（裁进 bounds）
- (NSRect)localRectForWindow:(FastyWindowHit *)hit {
    NSRect cocoa = FastyRectCGToCocoa(hit.cgFrame, self.primaryHeight);
    NSRect local = NSMakeRect(cocoa.origin.x - self.screenFrame.origin.x,
                              cocoa.origin.y - self.screenFrame.origin.y,
                              cocoa.size.width, cocoa.size.height);
    return NSIntersectionRect(local, self.bounds);
}

- (void)updateHoveredWindowAtLocal:(NSPoint)local {
    FastyWindowHit *hit = FastyFrontmostWindow([self cocoaPointFromLocal:local], self.windows, self.primaryHeight);
    if (hit != self.hoverWindow) {
        self.hoverWindow = hit;
        [self setNeedsDisplay:YES];
    }
}

- (void)resetCursorRects {
    if (!self.armed) {
        return;
    }
    NSCursor *cursor = self.windowOnly ? FastyCameraCursor() : [NSCursor crosshairCursor];
    [self addCursorRect:self.bounds cursor:cursor];
}

/// 锚点 + 当前点 → 规范化选区（clamp 进屏幕；square 时以锚点为固定角锁正方形）
- (NSRect)selectionRectFrom:(NSPoint)from to:(NSPoint)to square:(BOOL)square {
    CGFloat dx = to.x - from.x;
    CGFloat dy = to.y - from.y;
    if (square) {
        CGFloat side = MAX(fabs(dx), fabs(dy));
        dx = dx < 0 ? -side : side;
        dy = dy < 0 ? -side : side;
    }
    NSRect rect = NSMakeRect(MIN(from.x, from.x + dx), MIN(from.y, from.y + dy),
                             fabs(dx), fabs(dy));
    return NSIntersectionRect(rect, self.bounds);
}

#pragma mark 绘制

- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    NSRect bounds = self.bounds;
    NSColor *dim = [NSColor colorWithWhite:0.0 alpha:kFastyDimAlpha];
    [dim setFill];

    // 当前镂空区：拖拽选区优先，其次 hover 窗口（按下瞬间只收描边标签，不收洞口）
    NSRect hole = NSZeroRect;
    BOOL haveHole = NO;
    BOOL isWindowHover = NO;
    if (self.phase == FastyFreezePhaseSelecting) {
        hole = self.dragRect;
        haveHole = hole.size.width > 0.5 && hole.size.height > 0.5;
    } else if (self.hoverWindow && !self.highlightSuppressed) {
        hole = [self localRectForWindow:self.hoverWindow];
        haveHole = hole.size.width > 0.5 && hole.size.height > 0.5;
        isWindowHover = YES;
    }

    if (!haveHole) {
        NSRectFill(bounds);
        return;
    }

    NSRect top = NSMakeRect(bounds.origin.x, NSMaxY(hole), bounds.size.width, NSMaxY(bounds) - NSMaxY(hole));
    NSRect bottom = NSMakeRect(bounds.origin.x, bounds.origin.y, bounds.size.width, hole.origin.y - bounds.origin.y);
    NSRect left = NSMakeRect(bounds.origin.x, hole.origin.y, hole.origin.x - bounds.origin.x, hole.size.height);
    NSRect right = NSMakeRect(NSMaxX(hole), hole.origin.y, NSMaxX(bounds) - NSMaxX(hole), hole.size.height);
    if (top.size.height > 0) {
        NSRectFill(top);
    }
    if (bottom.size.height > 0) {
        NSRectFill(bottom);
    }
    if (left.size.width > 0) {
        NSRectFill(left);
    }
    if (right.size.width > 0) {
        NSRectFill(right);
    }

    NSBezierPath *border = [NSBezierPath bezierPathWithRect:NSInsetRect(hole, 0.5, 0.5)];
    border.lineWidth = isWindowHover ? 2.0 : 1.0;
    [[NSColor colorWithWhite:1.0 alpha:0.95] setStroke];
    [border stroke];

    if (isWindowHover) {
        [self drawWindowLabelForHole:hole];
    } else {
        [self drawSizeBadgeForHole:hole];
    }
}

/// 尺寸徽章（拖拽选区），绘制于洞口上沿
- (void)drawSizeBadgeForHole:(NSRect)hole {
    NSString *label = [NSString stringWithFormat:@"%d × %d",
        (int)lround(hole.size.width), (int)lround(hole.size.height)];
    [self drawBadgeWithLabel:label aboveHole:hole];
}

/// 窗口高亮标签：窗口名 + 实际像素尺寸
- (void)drawWindowLabelForHole:(NSRect)hole {
    FastyWindowHit *hit = self.hoverWindow;
    if (!hit) {
        return;
    }
    CGFloat scale = self.window.screen.backingScaleFactor > 0 ? self.window.screen.backingScaleFactor : 1.0;
    NSString *label = [NSString stringWithFormat:@"%@  %d × %d",
        hit.displayName,
        (int)lround(hole.size.width * scale),
        (int)lround(hole.size.height * scale)];
    [self drawBadgeWithLabel:label aboveHole:hole];
}

- (void)drawBadgeWithLabel:(NSString *)label aboveHole:(NSRect)hole {
    NSDictionary *attrs = @{
        NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium],
        NSForegroundColorAttributeName: [NSColor whiteColor],
    };
    NSSize textSize = [label sizeWithAttributes:attrs];
    CGFloat padX = 6.0;
    CGFloat padY = 3.0;
    NSRect badge = NSMakeRect(hole.origin.x,
                              MIN(NSMaxY(hole) + 6.0, NSMaxY(self.bounds) - textSize.height - padY * 2.0),
                              textSize.width + padX * 2.0,
                              textSize.height + padY * 2.0);
    if (NSMaxX(badge) > NSMaxX(self.bounds)) {
        badge.origin.x = NSMaxX(self.bounds) - badge.size.width;
    }
    NSBezierPath *badgePath = [NSBezierPath bezierPathWithRoundedRect:badge xRadius:4 yRadius:4];
    [[NSColor colorWithWhite:0.0 alpha:0.72] setFill];
    [badgePath fill];
    [label drawAtPoint:NSMakePoint(badge.origin.x + padX, badge.origin.y + padY) withAttributes:attrs];
}

#pragma mark 事件

- (void)mouseMoved:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    [self updateHoveredWindowAtLocal:[self convertPoint:event.locationInWindow fromView:nil]];
}

- (void)mouseExited:(NSEvent *)event {
    (void)event;
    if (self.hoverWindow) {
        self.hoverWindow = nil;
        [self setNeedsDisplay:YES];
    }
}

- (void)mouseDown:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    self.anchor = [self convertPoint:event.locationInWindow fromView:nil];
    self.phase = FastyFreezePhasePressing;
    self.dragActivated = NO;
    self.dragRect = NSZeroRect;
    // 按下瞬间收掉吸附描边：视觉焦点交给鼠标开始操作的地方（窗口状态不动，单击仍按它选窗）
    self.highlightSuppressed = YES;
    [self setNeedsDisplay:YES];
}

- (void)mouseDragged:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    if (self.windowOnly) {
        return; // 窗口专选模式禁止拖出自由选区（jietu 同款）
    }
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    if (self.phase == FastyFreezePhasePressing) {
        CGFloat dx = point.x - self.anchor.x;
        CGFloat dy = point.y - self.anchor.y;
        if (sqrt(dx * dx + dy * dy) < kFastyDragActivation) {
            return;
        }
        self.dragActivated = YES;
        self.phase = FastyFreezePhaseSelecting;
    }
    if (self.phase == FastyFreezePhaseSelecting) {
        self.dragRect = [self selectionRectFrom:self.anchor
                                             to:point
                                         square:(event.modifierFlags & NSEventModifierFlagShift) != 0];
        [self setNeedsDisplay:YES];
    }
}

- (void)mouseUp:(NSEvent *)event {
    if (!self.armed) {
        return;
    }
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];

    if (self.phase == FastyFreezePhaseSelecting) {
        // 松手即截（jietu 浮窗模式）：选区有效直接交付，否则退回 idle
        NSRect rect = self.dragRect;
        self.phase = FastyFreezePhaseIdle;
        self.dragActivated = NO;
        self.dragRect = NSZeroRect;
        self.highlightSuppressed = NO;
        if (rect.size.width >= kFastyMinSelectionPts && rect.size.height >= kFastyMinSelectionPts) {
            [self confirmWithLocalRect:rect];
            return;
        }
        [self setNeedsDisplay:YES];
        return;
    }

    if (self.phase == FastyFreezePhasePressing) {
        self.phase = FastyFreezePhaseIdle;
        self.highlightSuppressed = NO;
        // 单击：命中窗口 → 直接按窗口 frame 截图
        if (!self.dragActivated) {
            [self updateHoveredWindowAtLocal:point];
            if (self.hoverWindow) {
                NSRect local = [self localRectForWindow:self.hoverWindow];
                if (local.size.width >= kFastyMinSelectionPts && local.size.height >= kFastyMinSelectionPts) {
                    [self confirmWithLocalRect:local];
                    return;
                }
            }
        }
        [self setNeedsDisplay:YES];
    }
}

- (void)confirmWithLocalRect:(NSRect)local {
    NSPoint origin = [self cocoaPointFromLocal:local.origin];
    if (self.onConfirm) {
        self.onConfirm(NSMakeRect(origin.x, origin.y, local.size.width, local.size.height));
    }
}

- (void)rightMouseDown:(NSEvent *)event {
    (void)event;
    if (self.armed && self.onCancel) {
        self.onCancel();
    }
}

- (void)cancelOperation:(id)sender {
    (void)sender;
    if (self.armed && self.onCancel) {
        self.onCancel();
    }
}

- (void)keyDown:(NSEvent *)event {
    if (event.keyCode == 53) { // Esc
        if (self.armed && self.onCancel) {
            self.onCancel();
        }
        return;
    }
    [super keyDown:event];
}

@end

#pragma mark - 冻结面板

@interface FastyFreezePanel : NSPanel
@end
@implementation FastyFreezePanel
- (BOOL)canBecomeKeyWindow {
    return YES;
}
- (BOOL)canBecomeMainWindow {
    return NO;
}
@end

#pragma mark - 捕获与裁剪

static BOOL FastyWriteCGImagePNG(CGImageRef image, NSString *path) {
    if (!image || path.length == 0) {
        return NO;
    }
    NSURL *url = [NSURL fileURLWithPath:path];
    CGImageDestinationRef dest = CGImageDestinationCreateWithURL(
        (__bridge CFURLRef)url, CFSTR("public.png"), 1, NULL);
    if (!dest) {
        return NO;
    }
    CGImageDestinationAddImage(dest, image, NULL);
    BOOL ok = CGImageDestinationFinalize(dest);
    CFRelease(dest);
    return ok;
}

/// 若尺寸不一致则重绘到目标像素（仅兜底；正常路径应直接按 backing 捕获）。
static CGImageRef FastyImageByFitting(CGImageRef src, size_t width, size_t height) {
    if (!src || width < 1 || height < 1) {
        return NULL;
    }
    if (CGImageGetWidth(src) == width && CGImageGetHeight(src) == height) {
        return CGImageRetain(src);
    }
    CGColorSpaceRef space = CGImageGetColorSpace(src);
    BOOL releaseSpace = NO;
    if (!space) {
        space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        releaseSpace = YES;
    }
    CGContextRef ctx = CGBitmapContextCreate(
        NULL,
        width,
        height,
        8,
        0,
        space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host
    );
    if (releaseSpace) {
        CGColorSpaceRelease(space);
    }
    if (!ctx) {
        return NULL;
    }
    CGContextSetInterpolationQuality(ctx, kCGInterpolationNone);
    CGContextDrawImage(ctx, CGRectMake(0, 0, width, height), src);
    CGImageRef out = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return out;
}

/// 捕获指定显示器静帧，返回 +1 retain 的 CGImage（调用方 CGImageRelease）。失败返回 NULL。
/// 按 NSScreen backing 像素捕获，与冻结窗口 1:1，避免整屏拉伸发虚。
static CGImageRef FastyCaptureDisplayImage(CGDirectDisplayID displayID, size_t pixelW, size_t pixelH) {
    if (@available(macOS 14.0, *)) {
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        NSObject *lock = [NSObject new];
        __block BOOL expired = NO;
        __block CGImageRef captured = NULL;
        [SCShareableContent getShareableContentExcludingDesktopWindows:NO
            onScreenWindowsOnly:YES
            completionHandler:^(SCShareableContent *content, NSError *error) {
                @synchronized(lock) {
                    if (expired) {
                        return;
                    }
                }
                SCDisplay *target = nil;
                for (SCDisplay *display in content.displays) {
                    if (display.displayID == displayID) {
                        target = display;
                        break;
                    }
                }
                if (!target || error) {
                    dispatch_semaphore_signal(done);
                    return;
                }
                SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:target excludingWindows:@[]];
                SCStreamConfiguration *config = [SCStreamConfiguration new];
                config.width = pixelW;
                config.height = pixelH;
                config.showsCursor = NO;
                config.scalesToFit = NO;
                [SCScreenshotManager captureImageWithFilter:filter
                    configuration:config
                    completionHandler:^(CGImageRef image, NSError *captureError) {
                        @synchronized(lock) {
                            if (expired) {
                                return;
                            }
                            if (image && !captureError) {
                                captured = CGImageRetain(image);
                            }
                        }
                        dispatch_semaphore_signal(done);
                    }];
            }];
        if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC)) != 0) {
            @synchronized(lock) {
                expired = YES;
                if (captured) {
                    CGImageRelease(captured);
                    captured = NULL;
                }
            }
        }
        if (captured) {
            CGImageRef fitted = FastyImageByFitting(captured, pixelW, pixelH);
            CGImageRelease(captured);
            if (fitted) {
                return fitted;
            }
        }
    }

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    CGImageRef legacy = CGDisplayCreateImage(displayID);
#pragma clang diagnostic pop
    if (!legacy) {
        return NULL;
    }
    CGImageRef fitted = FastyImageByFitting(legacy, pixelW, pixelH);
    CGImageRelease(legacy);
    return fitted;
}

/// 将 Cocoa 全局选区裁剪为 PNG。displayFrame 为该屏 frame（点）。
static BOOL FastyCropSelectionToPath(
    CGImageRef fullImage,
    NSRect displayFrame,
    NSRect selectionGlobal,
    NSString *outputPath
) {
    if (!fullImage || displayFrame.size.width < 1 || displayFrame.size.height < 1) {
        return NO;
    }
    size_t pixelW = CGImageGetWidth(fullImage);
    size_t pixelH = CGImageGetHeight(fullImage);
    if (pixelW < 1 || pixelH < 1) {
        return NO;
    }

    CGFloat scaleX = (CGFloat)pixelW / displayFrame.size.width;
    CGFloat scaleY = (CGFloat)pixelH / displayFrame.size.height;

    NSRect clamped = NSIntersectionRect(selectionGlobal, displayFrame);
    if (clamped.size.width < kFastyMinSelectionPts || clamped.size.height < kFastyMinSelectionPts) {
        return NO;
    }

    // CGImage 裁剪矩形原点在图像左下
    CGFloat relX = clamped.origin.x - displayFrame.origin.x;
    CGFloat relY = clamped.origin.y - displayFrame.origin.y;
    CGFloat px = floor(relX * scaleX);
    CGFloat py = floor(relY * scaleY);
    CGFloat pw = ceil(clamped.size.width * scaleX);
    CGFloat ph = ceil(clamped.size.height * scaleY);

    px = MAX(0, MIN(px, (CGFloat)pixelW - 1));
    py = MAX(0, MIN(py, (CGFloat)pixelH - 1));
    pw = MAX(1, MIN(pw, (CGFloat)pixelW - px));
    ph = MAX(1, MIN(ph, (CGFloat)pixelH - py));

    CGRect crop = CGRectMake(px, py, pw, ph);
    CGImageRef cropped = CGImageCreateWithImageInRect(fullImage, crop);
    if (!cropped) {
        return NO;
    }
    BOOL ok = FastyWriteCGImagePNG(cropped, outputPath);
    CGImageRelease(cropped);
    return ok;
}

#pragma mark - 多屏冻结 UI

/// 主线程为每屏建覆盖面板；任一屏确认/取消都汇入同一 settle。
/// captures 中的 image 在 UI 期间由调用方持有，本函数不参与其生命周期。
static int FastyRunFreezeUI(
    NSArray<FastyScreenCapture *> *captures,
    NSArray<FastyWindowHit *> *windows,
    CGFloat primaryHeight,
    BOOL windowOnly,
    NSString *outputPath,
    double *outX,
    double *outY,
    double *outW,
    double *outH
) {
    __block FastyFreezeResult result = FastyFreezeResultFailed;
    __block NSRect confirmedRect = NSZeroRect;
    __block BOOL settled = NO;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);

    void (^finish)(FastyFreezeResult) = ^(FastyFreezeResult code) {
        result = code;
        dispatch_semaphore_signal(done);
    };

    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            NSMutableArray<NSPanel *> *panels = [NSMutableArray array];
            NSMutableArray<FastyFreezeView *> *overlays = [NSMutableArray array];
            __block id localMonitor = nil;
            __block id globalMonitor = nil;

            void (^teardown)(void) = ^{
                if (localMonitor) {
                    [NSEvent removeMonitor:localMonitor];
                    localMonitor = nil;
                }
                if (globalMonitor) {
                    [NSEvent removeMonitor:globalMonitor];
                    globalMonitor = nil;
                }
                for (NSPanel *panel in panels) {
                    panel.alphaValue = 0;
                    [panel orderOut:nil];
                }
                [panels removeAllObjects];
                [[NSCursor arrowCursor] set];
            };
            void (^settle)(FastyFreezeResult, NSRect) = ^(FastyFreezeResult code, NSRect rect) {
                if (settled) {
                    return;
                }
                settled = YES;
                teardown();
                if (code == FastyFreezeResultConfirmed) {
                    confirmedRect = rect;
                }
                finish(code);
            };
            void (^cancelAll)(void) = ^{
                settle(FastyFreezeResultCancelled, NSZeroRect);
            };
            void (^confirmOnCapture)(FastyScreenCapture *, NSRect) = ^(FastyScreenCapture *capture, NSRect cocoaRect) {
                BOOL ok = FastyCropSelectionToPath(capture.image, capture.screenFrame, cocoaRect, outputPath);
                settle(ok ? FastyFreezeResultConfirmed : FastyFreezeResultFailed, cocoaRect);
            };

            for (FastyScreenCapture *capture in captures) {
                NSRect screenFrame = capture.screenFrame;

                // 非激活 Panel：不抢前台焦点，避免切换 App 造成闪动。
                // 不能把 screenFrame 直接塞进 contentRect：缩放/副屏上 AppKit 会把原点
                // 乘以 backingScale 导致面板跑到屏幕外（jietu 实测坑），先零尺寸建再 setFrame。
                FastyFreezePanel *panel = [[FastyFreezePanel alloc]
                    initWithContentRect:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)
                    styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                    backing:NSBackingStoreBuffered
                    defer:NO
                    screen:capture.screen];
                [panel setFrame:screenFrame display:NO];
                panel.opaque = YES;
                panel.backgroundColor = NSColor.blackColor;
                panel.hasShadow = NO;
                panel.level = CGShieldingWindowLevel();
                panel.hidesOnDeactivate = NO;
                panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces
                    | NSWindowCollectionBehaviorFullScreenAuxiliary
                    | NSWindowCollectionBehaviorStationary;
                panel.releasedWhenClosed = NO;
                panel.ignoresMouseEvents = NO;
                panel.animationBehavior = NSWindowAnimationBehaviorNone;
                panel.alphaValue = 0.0;
                // 与屏幕同色域，避免 P3→sRGB 转换让抗锯齿文字变软、变糊
                if (capture.screen.colorSpace) {
                    panel.colorSpace = capture.screen.colorSpace;
                }

                FastyFreezeImageView *imageHost = [[FastyFreezeImageView alloc]
                    initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)];
                [imageHost setFreezeCGImage:capture.image pointSize:screenFrame.size];

                FastyFreezeView *overlay = [[FastyFreezeView alloc]
                    initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)
                      screenFrame:screenFrame
                          windows:windows
                       windowOnly:windowOnly
                    primaryHeight:primaryHeight];
                overlay.onConfirm = ^(NSRect cocoaGlobalRect) {
                    confirmOnCapture(capture, cocoaGlobalRect);
                };
                overlay.onCancel = cancelAll;

                NSView *root = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)];
                [root addSubview:imageHost];
                [root addSubview:overlay];
                panel.contentView = root;

                [panels addObject:panel];
                [overlays addObject:overlay];
            }

            // Esc 监听一套即可（settle 幂等；local 只在 app 激活时收得到，global 兜底）
            localMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                handler:^NSEvent *(NSEvent *event) {
                    if (event.keyCode == 53) {
                        cancelAll();
                        return nil;
                    }
                    return event;
                }];
            globalMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                handler:^(NSEvent *event) {
                    if (event.keyCode == 53) {
                        cancelAll();
                    }
                }];

            // 全部建好再统一上屏，避免逐屏出现的闪烁
            for (NSPanel *panel in panels) {
                [panel orderFrontRegardless];
                [panel displayIfNeeded];
                panel.alphaValue = 1.0;
            }
            [[NSCursor crosshairCursor] set];
            if (panels.firstObject) {
                [panels.firstObject makeFirstResponder:overlays.firstObject];
            }
            // 静默期内禁输入，躲开触发截图瞬间的杂散点击
            for (FastyFreezeView *view in overlays) {
                [view armAfterDelay];
            }
        }
    });

    long wait = dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 30LL * 60LL * NSEC_PER_SEC));
    if (wait != 0) {
        dispatch_sync(dispatch_get_main_queue(), ^{
            for (NSWindow *window in NSApp.windows) {
                if ([window isKindOfClass:[FastyFreezePanel class]]) {
                    [window orderOut:nil];
                }
            }
        });
        return (int)FastyFreezeResultFailed;
    }

    if (result == FastyFreezeResultConfirmed && outX && outY && outW && outH) {
        *outX = confirmedRect.origin.x;
        *outY = confirmedRect.origin.y;
        *outW = confirmedRect.size.width;
        *outH = confirmedRect.size.height;
    }
    return (int)result;
}

int fasty_freeze_area_capture(
    const char *outputPath,
    int windowOnly,
    double *outX,
    double *outY,
    double *outW,
    double *outH
) {
    @autoreleasepool {
        if (!outputPath) {
            return (int)FastyFreezeResultFailed;
        }
        NSString *outPath = [NSString stringWithUTF8String:outputPath];
        if (outPath.length == 0) {
            return (int)FastyFreezeResultFailed;
        }

        // 屏幕元数据在主线程采集（NSScreen 线程约定）；窗口列表线程安全。
        __block CGFloat primaryHeight = 0;
        NSMutableArray<FastyScreenCapture *> *captures = [NSMutableArray array];
        dispatch_sync(dispatch_get_main_queue(), ^{
            primaryHeight = NSScreen.screens.firstObject.frame.size.height;
            for (NSScreen *screen in NSScreen.screens) {
                NSNumber *displayNumber = screen.deviceDescription[@"NSScreenNumber"];
                if (!displayNumber || primaryHeight <= 0) {
                    continue;
                }
                FastyScreenCapture *capture = [FastyScreenCapture new];
                capture.displayID = (CGDirectDisplayID)displayNumber.unsignedIntValue;
                capture.screen = screen;
                capture.screenFrame = screen.frame;
                CGFloat scale = screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 1.0;
                capture.pixelW = (size_t)MAX(1, lround(screen.frame.size.width * scale));
                capture.pixelH = (size_t)MAX(1, lround(screen.frame.size.height * scale));
                [captures addObject:capture];
            }
        });
        if (captures.count == 0) {
            return (int)FastyFreezeResultFailed;
        }

        // 逐屏冻结（后台线程阻塞等待）；失败的屏不参与本次截图
        NSMutableArray<FastyScreenCapture *> *ready = [NSMutableArray array];
        for (FastyScreenCapture *capture in captures) {
            capture.image = FastyCaptureDisplayImage(capture.displayID, capture.pixelW, capture.pixelH);
            if (capture.image) {
                [ready addObject:capture];
            }
        }
        if (ready.count == 0) {
            return (int)FastyFreezeResultFailed;
        }

        NSArray<FastyWindowHit *> *windows = FastyEnumerateWindows(getpid());

        int uiStatus = FastyRunFreezeUI(
            ready, windows, primaryHeight, windowOnly != 0, outPath, outX, outY, outW, outH);

        for (FastyScreenCapture *capture in captures) {
            if (capture.image) {
                CGImageRelease(capture.image);
                capture.image = NULL;
            }
        }
        return uiStatus;
    }
}
