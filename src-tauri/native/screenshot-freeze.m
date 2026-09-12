// @author ixxxxoooo
// 区域截图冻结框选：先静帧，再在静图上拖拽选区并裁剪
#import "screenshot-freeze.h"
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>

static const CGFloat kFastyMinSelectionPts = 2.0;
static const CGFloat kFastyDimAlpha = 0.45;

typedef NS_ENUM(NSInteger, FastyFreezeResult) {
    FastyFreezeResultConfirmed = 0,
    FastyFreezeResultCancelled = 1,
    FastyFreezeResultFailed = 2,
};

@interface FastyFreezeView : NSView
@property(nonatomic, assign) NSPoint startPoint;
@property(nonatomic, assign) NSPoint currentPoint;
@property(nonatomic, assign) BOOL dragging;
@property(nonatomic, assign) BOOL hasSelection;
@property(nonatomic, copy) void (^onConfirm)(NSRect cocoaGlobalRect);
@property(nonatomic, copy) void (^onCancel)(void);
@end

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

- (NSRect)selectionRectLocal {
    CGFloat x = MIN(self.startPoint.x, self.currentPoint.x);
    CGFloat y = MIN(self.startPoint.y, self.currentPoint.y);
    CGFloat w = fabs(self.currentPoint.x - self.startPoint.x);
    CGFloat h = fabs(self.currentPoint.y - self.startPoint.y);
    return NSMakeRect(x, y, w, h);
}

- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    NSRect bounds = self.bounds;
    NSColor *dim = [NSColor colorWithWhite:0.0 alpha:kFastyDimAlpha];
    [dim setFill];

    // 定格即压暗，让用户立刻感知「已冻结」；拖拽后选区镂空
    if (!self.dragging && !self.hasSelection) {
        NSRectFill(bounds);
        return;
    }

    NSRect sel = [self selectionRectLocal];
    if (sel.size.width < 0.5 || sel.size.height < 0.5) {
        NSRectFill(bounds);
        return;
    }

    NSRect top = NSMakeRect(bounds.origin.x, NSMaxY(sel), bounds.size.width, NSMaxY(bounds) - NSMaxY(sel));
    NSRect bottom = NSMakeRect(bounds.origin.x, bounds.origin.y, bounds.size.width, sel.origin.y - bounds.origin.y);
    NSRect left = NSMakeRect(bounds.origin.x, sel.origin.y, sel.origin.x - bounds.origin.x, sel.size.height);
    NSRect right = NSMakeRect(NSMaxX(sel), sel.origin.y, NSMaxX(bounds) - NSMaxX(sel), sel.size.height);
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

    NSBezierPath *border = [NSBezierPath bezierPathWithRect:NSInsetRect(sel, 0.5, 0.5)];
    border.lineWidth = 1.0;
    [[NSColor colorWithWhite:1.0 alpha:0.95] setStroke];
    [border stroke];

    NSString *label = [NSString stringWithFormat:@"%d × %d",
        (int)lround(sel.size.width), (int)lround(sel.size.height)];
    NSDictionary *attrs = @{
        NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium],
        NSForegroundColorAttributeName: [NSColor whiteColor],
    };
    NSSize textSize = [label sizeWithAttributes:attrs];
    CGFloat padX = 6.0;
    CGFloat padY = 3.0;
    NSRect badge = NSMakeRect(
        sel.origin.x,
        MIN(NSMaxY(sel) + 6.0, NSMaxY(bounds) - textSize.height - padY * 2.0),
        textSize.width + padX * 2.0,
        textSize.height + padY * 2.0
    );
    if (NSMaxX(badge) > NSMaxX(bounds)) {
        badge.origin.x = NSMaxX(bounds) - badge.size.width;
    }
    NSBezierPath *badgePath = [NSBezierPath bezierPathWithRoundedRect:badge xRadius:4 yRadius:4];
    [[NSColor colorWithWhite:0.0 alpha:0.72] setFill];
    [badgePath fill];
    [label drawAtPoint:NSMakePoint(badge.origin.x + padX, badge.origin.y + padY) withAttributes:attrs];
}

- (void)mouseDown:(NSEvent *)event {
    self.startPoint = [self convertPoint:event.locationInWindow fromView:nil];
    self.currentPoint = self.startPoint;
    self.dragging = YES;
    self.hasSelection = YES;
    [self setNeedsDisplay:YES];
}

- (void)mouseDragged:(NSEvent *)event {
    if (!self.dragging) {
        return;
    }
    self.currentPoint = [self convertPoint:event.locationInWindow fromView:nil];
    [self setNeedsDisplay:YES];
}

- (void)mouseUp:(NSEvent *)event {
    if (!self.dragging) {
        return;
    }
    self.currentPoint = [self convertPoint:event.locationInWindow fromView:nil];
    self.dragging = NO;
    NSRect local = [self selectionRectLocal];
    if (local.size.width < kFastyMinSelectionPts || local.size.height < kFastyMinSelectionPts) {
        self.hasSelection = NO;
        [self setNeedsDisplay:YES];
        return;
    }
    NSRect windowRect = [self convertRect:local toView:nil];
    NSRect screenRect = [self.window convertRectToScreen:windowRect];
    if (self.onConfirm) {
        self.onConfirm(screenRect);
    }
}

- (void)rightMouseDown:(NSEvent *)event {
    (void)event;
    if (self.onCancel) {
        self.onCancel();
    }
}

- (void)cancelOperation:(id)sender {
    (void)sender;
    if (self.onCancel) {
        self.onCancel();
    }
}

- (void)keyDown:(NSEvent *)event {
    if (event.keyCode == 53) { // Esc
        if (self.onCancel) {
            self.onCancel();
        }
        return;
    }
    [super keyDown:event];
}

@end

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

static CGDirectDisplayID FastyCursorDisplayID(void) {
    CGEventRef event = CGEventCreate(NULL);
    CGPoint point = event ? CGEventGetLocation(event) : CGPointZero;
    if (event) {
        CFRelease(event);
    }
    CGDirectDisplayID displayID = CGMainDisplayID();
    uint32_t count = 0;
    CGGetDisplaysWithPoint(point, 1, &displayID, &count);
    if (!count) {
        displayID = CGMainDisplayID();
    }
    return displayID;
}

static NSScreen *FastyScreenForDisplayID(CGDirectDisplayID displayID) {
    for (NSScreen *screen in NSScreen.screens) {
        NSDictionary *desc = screen.deviceDescription;
        NSNumber *num = desc[@"NSScreenNumber"];
        if (num && num.unsignedIntValue == displayID) {
            return screen;
        }
    }
    return NSScreen.mainScreen ?: NSScreen.screens.firstObject;
}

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

/// 屏幕当前 backing 像素（点 × scale）。缩放分辨率下这才是「看见的」像素，不能用硬件原生分辨率。
static void FastyScreenBackingPixels(NSScreen *screen, size_t *outW, size_t *outH) {
    CGFloat scale = screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 1.0;
    *outW = (size_t)MAX(1, lround(screen.frame.size.width * scale));
    *outH = (size_t)MAX(1, lround(screen.frame.size.height * scale));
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
static CGImageRef FastyCaptureDisplayImage(CGDirectDisplayID displayID, NSScreen *screen) {
    size_t pixelW = 0;
    size_t pixelH = 0;
    FastyScreenBackingPixels(screen, &pixelW, &pixelH);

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

static int FastyRunFreezeUI(
    CGImageRef fullImage,
    NSScreen *screen,
    NSString *outputPath,
    double *outX,
    double *outY,
    double *outW,
    double *outH
) {
    __block FastyFreezeResult result = FastyFreezeResultFailed;
    __block NSRect confirmedRect = NSZeroRect;
    dispatch_semaphore_t done = dispatch_semaphore_create(0);

    void (^finish)(FastyFreezeResult) = ^(FastyFreezeResult code) {
        result = code;
        dispatch_semaphore_signal(done);
    };

    // 调用方已持有 fullImage；UI 结束前由 settle 释放
    CGImageRetain(fullImage);

    dispatch_async(dispatch_get_main_queue(), ^{
        @autoreleasepool {
            if (!fullImage) {
                finish(FastyFreezeResultFailed);
                return;
            }

            NSRect screenFrame = screen.frame;

            // 非激活 Panel：不抢前台焦点，避免切换 App 造成闪动
            FastyFreezePanel *panel = [[FastyFreezePanel alloc]
                initWithContentRect:screenFrame
                styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                backing:NSBackingStoreBuffered
                defer:NO
                screen:screen];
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
            if (screen.colorSpace) {
                panel.colorSpace = screen.colorSpace;
            }

            FastyFreezeImageView *imageHost = [[FastyFreezeImageView alloc]
                initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)];
            [imageHost setFreezeCGImage:fullImage pointSize:screenFrame.size];

            FastyFreezeView *overlay = [[FastyFreezeView alloc]
                initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)];

            __block id localMonitor = nil;
            __block id globalMonitor = nil;
            __block BOOL settled = NO;
            __weak FastyFreezePanel *weakPanel = panel;
            void (^teardown)(void) = ^{
                if (localMonitor) {
                    [NSEvent removeMonitor:localMonitor];
                    localMonitor = nil;
                }
                if (globalMonitor) {
                    [NSEvent removeMonitor:globalMonitor];
                    globalMonitor = nil;
                }
                [[NSCursor arrowCursor] set];
                FastyFreezePanel *strongPanel = weakPanel;
                if (strongPanel) {
                    strongPanel.alphaValue = 0;
                    [strongPanel orderOut:nil];
                }
            };
            void (^settle)(FastyFreezeResult, NSRect) = ^(FastyFreezeResult code, NSRect rect) {
                if (settled) {
                    return;
                }
                settled = YES;
                teardown();
                CGImageRelease(fullImage);
                if (code == FastyFreezeResultConfirmed) {
                    confirmedRect = rect;
                }
                finish(code);
            };

            overlay.onCancel = ^{
                settle(FastyFreezeResultCancelled, NSZeroRect);
            };
            overlay.onConfirm = ^(NSRect cocoaGlobalRect) {
                BOOL ok = FastyCropSelectionToPath(fullImage, screenFrame, cocoaGlobalRect, outputPath);
                settle(ok ? FastyFreezeResultConfirmed : FastyFreezeResultFailed, cocoaGlobalRect);
            };

            NSView *root = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, screenFrame.size.width, screenFrame.size.height)];
            [root addSubview:imageHost];
            [root addSubview:overlay];
            panel.contentView = root;

            void (^handleEsc)(void) = ^{
                if (overlay.onCancel) {
                    overlay.onCancel();
                }
            };
            localMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                handler:^NSEvent *(NSEvent *event) {
                    if (event.keyCode == 53) {
                        handleEsc();
                        return nil;
                    }
                    return event;
                }];
            globalMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                handler:^(NSEvent *event) {
                    if (event.keyCode == 53) {
                        handleEsc();
                    }
                }];

            [panel setFrame:screenFrame display:NO];
            [panel orderFrontRegardless];
            [panel displayIfNeeded];
            panel.alphaValue = 1.0;
            [[NSCursor crosshairCursor] set];
            [panel makeFirstResponder:overlay];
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

        CGDirectDisplayID displayID = FastyCursorDisplayID();
        NSScreen *screen = FastyScreenForDisplayID(displayID);
        if (!screen) {
            return (int)FastyFreezeResultFailed;
        }

        CGImageRef freezeImage = FastyCaptureDisplayImage(displayID, screen);
        if (!freezeImage) {
            return (int)FastyFreezeResultFailed;
        }

        int uiStatus = FastyRunFreezeUI(freezeImage, screen, outPath, outX, outY, outW, outH);
        CGImageRelease(freezeImage);
        return uiStatus;
    }
}
