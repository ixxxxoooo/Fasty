// @author ixxxxoooo
// 单帧捕获直接使用 ScreenCaptureKit。此函数仅允许在后台工作线程调用。
#import <AppKit/AppKit.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <ImageIO/ImageIO.h>

// ─── 交互框选坐标追踪（监听系统 screencapture 拖拽）───
static NSPoint gSelectionDown;
static NSPoint gSelectionUp;
static BOOL gSelectionHaveDown = NO;
static BOOL gSelectionHaveUp = NO;
static CFMachPortRef gSelectionTap = NULL;
static CFRunLoopSourceRef gSelectionSource = NULL;
static CFRunLoopRef gSelectionLoop = NULL;
static NSThread *gSelectionThread = nil;

static CGEventRef fastySelectionTap(CGEventTapProxy proxy, CGEventType type, CGEventRef event, void *refcon) {
    (void)proxy; (void)refcon;
    if (type == kCGEventTapDisabledByTimeout || type == kCGEventTapDisabledByUserInput) {
        if (gSelectionTap) CGEventTapEnable(gSelectionTap, true);
        return event;
    }
    if (type == kCGEventLeftMouseDown) {
        gSelectionDown = NSEvent.mouseLocation;
        gSelectionHaveDown = YES;
        gSelectionHaveUp = NO;
    } else if (type == kCGEventLeftMouseUp && gSelectionHaveDown) {
        gSelectionUp = NSEvent.mouseLocation;
        gSelectionHaveUp = YES;
    }
    return event;
}

static void fastySelectionThreadMain(void) {
    @autoreleasepool {
        gSelectionLoop = CFRunLoopGetCurrent();
        CGEventMask mask = CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventLeftMouseUp);
        gSelectionTap = CGEventTapCreate(kCGSessionEventTap, kCGHeadInsertEventTap, kCGEventTapOptionListenOnly, mask, fastySelectionTap, NULL);
        if (!gSelectionTap) {
            gSelectionLoop = NULL;
            return;
        }
        gSelectionSource = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, gSelectionTap, 0);
        CFRunLoopAddSource(gSelectionLoop, gSelectionSource, kCFRunLoopCommonModes);
        CGEventTapEnable(gSelectionTap, true);
        CFRunLoopRun();
    }
}

void fasty_selection_tracker_start(void) {
    gSelectionHaveDown = NO;
    gSelectionHaveUp = NO;
    if (gSelectionThread) return;
    gSelectionThread = [[NSThread alloc] initWithBlock:^{ fastySelectionThreadMain(); }];
    gSelectionThread.name = @"fasty.selection-tracker";
    [gSelectionThread start];
    // 等待 tap 就绪（最多约 200ms）
    for (int i = 0; i < 20 && !gSelectionTap; i++) {
        [NSThread sleepForTimeInterval:0.01];
    }
}

int fasty_selection_tracker_take(double *x, double *y, double *w, double *h) {
    if (!gSelectionHaveDown || !gSelectionHaveUp || !x || !y || !w || !h) return 0;
    CGFloat minX = MIN(gSelectionDown.x, gSelectionUp.x);
    CGFloat maxX = MAX(gSelectionDown.x, gSelectionUp.x);
    CGFloat minY = MIN(gSelectionDown.y, gSelectionUp.y);
    CGFloat maxY = MAX(gSelectionDown.y, gSelectionUp.y);
    CGFloat width = maxX - minX;
    CGFloat height = maxY - minY;
    if (width < 2.0 || height < 2.0) return 0;
    *x = minX; *y = minY; *w = width; *h = height;
    return 1;
}

void fasty_selection_tracker_stop(void) {
    if (gSelectionLoop) {
        CFRunLoopRef loop = gSelectionLoop;
        gSelectionLoop = NULL;
        CFRunLoopPerformBlock(loop, kCFRunLoopCommonModes, ^{
            if (gSelectionTap) {
                CGEventTapEnable(gSelectionTap, false);
                if (gSelectionSource) CFRunLoopRemoveSource(CFRunLoopGetCurrent(), gSelectionSource, kCFRunLoopCommonModes);
                CFMachPortInvalidate(gSelectionTap);
                CFRelease(gSelectionTap);
                gSelectionTap = NULL;
            }
            if (gSelectionSource) { CFRelease(gSelectionSource); gSelectionSource = NULL; }
            CFRunLoopStop(CFRunLoopGetCurrent());
        });
        CFRunLoopWakeUp(loop);
    }
    gSelectionThread = nil;
    gSelectionHaveDown = NO;
    gSelectionHaveUp = NO;
}

/// 将 NSWindow 放到内容锚点上方（Cocoa 点坐标）。chromeTop 为标题栏+工具栏高度。
void fasty_position_window_over_content(void *nswindow, double contentX, double contentY, double contentW, double contentH, double winW, double winH, double chromeTop) {
    if (!nswindow || winW < 1 || winH < 1 || contentW < 1 || contentH < 1) return;
    NSWindow *window = (__bridge NSWindow *)nswindow;
    CGFloat bodyH = MAX(1.0, winH - chromeTop);
    CGFloat offsetX = MAX(0.0, (winW - contentW) / 2.0);
    CGFloat offsetY = MAX(0.0, (bodyH - contentH) / 2.0);
    NSRect frame = NSMakeRect(contentX - offsetX, contentY - offsetY, winW, winH);
    [window setFrame:frame display:NO];
}

int fasty_capture_display(const char *outputPath) {
    @autoreleasepool {
        if (@available(macOS 14.0, *)) {
            NSString *path = [NSString stringWithUTF8String:outputPath];
            CGEventRef event = CGEventCreate(NULL);
            CGPoint point = event ? CGEventGetLocation(event) : CGPointZero;
            if (event) CFRelease(event);
            CGDirectDisplayID displayID = CGMainDisplayID();
            uint32_t count = 0;
            CGGetDisplaysWithPoint(point, 1, &displayID, &count);
            if (!count) displayID = CGMainDisplayID();
            dispatch_semaphore_t done = dispatch_semaphore_create(0);
            NSObject *lock = [NSObject new];
            __block BOOL expired = NO;
            __block int status = 2;
            [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES
                completionHandler:^(SCShareableContent *content, NSError *error) {
                @synchronized(lock) { if (expired) return; }
                SCDisplay *target = nil;
                for (SCDisplay *display in content.displays) if (display.displayID == displayID) { target = display; break; }
                if (!target || error) { dispatch_semaphore_signal(done); return; }
                SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:target excludingWindows:@[]];
                SCStreamConfiguration *config = [SCStreamConfiguration new];
                config.width = CGDisplayPixelsWide(displayID);
                config.height = CGDisplayPixelsHigh(displayID);
                config.showsCursor = NO;
                [SCScreenshotManager captureImageWithFilter:filter configuration:config
                    completionHandler:^(CGImageRef image, NSError *captureError) {
                    @synchronized(lock) {
                        if (expired) return;
                        if (image && !captureError) {
                            CGImageDestinationRef destination = CGImageDestinationCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], CFSTR("public.png"), 1, NULL);
                            if (destination) {
                                CGImageDestinationAddImage(destination, image, NULL);
                                status = CGImageDestinationFinalize(destination) ? 0 : 2;
                                CFRelease(destination);
                            }
                        }
                    }
                    dispatch_semaphore_signal(done);
                }];
            }];
            if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC)) != 0) {
                @synchronized(lock) { expired = YES; status = 2; }
            }
            return status;
        }
        return 1;
    }
}
