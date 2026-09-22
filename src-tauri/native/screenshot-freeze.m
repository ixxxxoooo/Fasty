// @author ixxxxoooo
// 截图遮罩 —— 会话模型 / 屏幕静帧捕获 / 会话登记 / C ABI。
// 遮罩 UI（选区、手柄、标注、工具栏）在 screenshot-overlay-canvas.m。
#import "screenshot-freeze.h"
#import "screenshot-overlay-internal.h"

#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <ImageIO/ImageIO.h>

static const CGFloat kFastyHitTolerance = 2.0; // 窗口命中判定外扩（点）

/// 本模块日志（控制台过滤：[FastyCapture]）。
static void FastyCaptureLog(NSString *fmt, ...) NS_FORMAT_FUNCTION(1, 2);
static void FastyCaptureLog(NSString *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    NSString *message = [[NSString alloc] initWithFormat:fmt arguments:args];
    va_end(args);
    NSLog(@"[FastyCapture] %@", message);
}

/// 已 pop 到主线程执行；已在主线程时直接执行，避免 dispatch_sync 自锁。
static void FastyRunOnMainSync(dispatch_block_t block) {
    if (NSThread.isMainThread) {
        block();
    } else {
        dispatch_sync(dispatch_get_main_queue(), block);
    }
}

/// NSScreen 的 backingScaleFactor 只能在主线程读。
static CGFloat FastyScreenBackingScale(NSScreen *screen) {
    __block CGFloat scale = 1.0;
    FastyRunOnMainSync(^{
        scale = screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 1.0;
    });
    return scale;
}

#pragma mark - 窗口吸附

@implementation FastyWindowHit
- (NSString *)displayName {
    return self.title.length > 0 ? self.title : self.ownerName;
}
@end

NSArray<FastyWindowHit *> *FastyEnumerateWindows(pid_t excludedPID) {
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
        // 只要普通窗口与面板层级，且不是自身进程（遮罩不能吸附自己）
        if (layer < 0 || layer > 25 || alpha <= 0.05 || ownerPID == excludedPID) {
            continue;
        }
        NSString *ownerName = entry[(__bridge NSString *)kCGWindowOwnerName] ?: @"";
        NSString *title = entry[(__bridge NSString *)kCGWindowName] ?: @"";
        // 过滤系统服务层（如 Window Server 合成/光标图层）及无归属的幽灵窗口
        if (ownerName.length == 0 || [ownerName isEqualToString:@"Window Server"] ||
            [ownerName isEqualToString:@"WindowManager"]) {
            continue;
        }
        NSDictionary *bounds = entry[(__bridge NSString *)kCGWindowBounds];
        if (![bounds isKindOfClass:[NSDictionary class]]) {
            continue;
        }
        CGRect frame = CGRectMake([bounds[@"X"] doubleValue], [bounds[@"Y"] doubleValue],
                                  [bounds[@"Width"] doubleValue], [bounds[@"Height"] doubleValue]);
        // 提示气泡、tooltip 不值得吸附
        if (frame.size.width < 48 || frame.size.height < 48) {
            continue;
        }
        FastyWindowHit *hit = [FastyWindowHit new];
        hit.windowID = (CGWindowID)[entry[(__bridge NSString *)kCGWindowNumber] unsignedIntValue];
        hit.cgFrame = frame;
        hit.ownerName = ownerName;
        hit.title = title;
        [result addObject:hit];
    }
    CFRelease(raw);
    return result;
}

NSRect FastyRectCGToCocoa(CGRect rect, CGFloat primaryHeight) {
    return NSMakeRect(rect.origin.x, primaryHeight - rect.origin.y - rect.size.height,
                      rect.size.width, rect.size.height);
}

FastyWindowHit *FastyFrontmostWindow(NSPoint cocoaGlobal,
                                     NSArray<FastyWindowHit *> *windows,
                                     CGFloat primaryHeight) {
    for (FastyWindowHit *hit in windows) {
        NSRect frame = FastyRectCGToCocoa(hit.cgFrame, primaryHeight);
        frame = NSInsetRect(frame, -kFastyHitTolerance, -kFastyHitTolerance);
        if (NSPointInRect(cocoaGlobal, frame)) {
            return hit;
        }
    }
    return nil;
}

#pragma mark - 静帧

@implementation FastyCaptureScreen
- (void)dealloc {
    if (_image) {
        CGImageRelease(_image);
        _image = NULL;
    }
}
- (CGSize)pixelSize {
    if (!_image) {
        return CGSizeZero;
    }
    return CGSizeMake(CGImageGetWidth(_image), CGImageGetHeight(_image));
}
- (CGFloat)scale {
    CGFloat width = MAX(1.0, self.frame.size.width);
    return MAX(1.0, self.pixelSize.width / width);
}
@end

#pragma mark - 会话

@implementation FastyCaptureSession

- (instancetype)init {
    self = [super init];
    if (self) {
        _screens = [NSMutableArray array];
        _annotations = [NSMutableArray array];
        _undoStack = [NSMutableArray array];
        _redoStack = [NSMutableArray array];
        _selection = NSZeroRect;
        _selectionScreen = -1;
        _nextCounter = 1;
        _dimsBackdrop = YES;
    }
    return self;
}

- (FastyCaptureScreen *)selectionScreenEntry {
    if (self.selectionScreen < 0 || self.selectionScreen >= (NSInteger)self.screens.count) {
        return nil;
    }
    return self.screens[(NSUInteger)self.selectionScreen];
}

- (NSSize)selectionPointSize {
    return self.selection.size;
}

- (CGImageRef)baseImage {
    FastyCaptureScreen *entry = [self selectionScreenEntry];
    if (!entry || !entry.image) {
        return NULL;
    }
    NSRect local = NSMakeRect(self.selection.origin.x - entry.frame.origin.x,
                              self.selection.origin.y - entry.frame.origin.y,
                              self.selection.size.width, self.selection.size.height);
    CGFloat scale = [entry scale];
    CGSize pixels = [entry pixelSize];
    CGRect pixelRect = CGRectMake(local.origin.x * scale,
                                  pixels.height - (local.origin.y + local.size.height) * scale,
                                  local.size.width * scale,
                                  local.size.height * scale);
    pixelRect = CGRectIntegral(CGRectIntersection(pixelRect, CGRectMake(0, 0, pixels.width, pixels.height)));
    if (pixelRect.size.width < 1 || pixelRect.size.height < 1) {
        return NULL;
    }
    return CGImageCreateWithImageInRect(entry.image, pixelRect);
}

@end

#pragma mark - 会话登记

static NSMutableDictionary<NSString *, FastyCaptureSession *> *FastySessions(void) {
    static NSMutableDictionary<NSString *, FastyCaptureSession *> *sessions = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        sessions = [NSMutableDictionary dictionary];
    });
    return sessions;
}

static NSLock *FastySessionLock(void) {
    static NSLock *lock = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        lock = [NSLock new];
    });
    return lock;
}

FastyCaptureSession *FastyCaptureSessionGet(NSString *identifier) {
    if (!identifier.length) {
        return nil;
    }
    [FastySessionLock() lock];
    FastyCaptureSession *session = FastySessions()[identifier];
    [FastySessionLock() unlock];
    return session;
}

void FastyCaptureSessionRegister(FastyCaptureSession *session) {
    if (!session.identifier.length) {
        return;
    }
    [FastySessionLock() lock];
    FastySessions()[session.identifier] = session;
    [FastySessionLock() unlock];
}

void FastyCaptureSessionRemove(NSString *identifier) {
    if (!identifier.length) {
        return;
    }
    [FastySessionLock() lock];
    [FastySessions() removeObjectForKey:identifier];
    [FastySessionLock() unlock];
}

void FastyCaptureSessionRemoveAll(void) {
    [FastySessionLock() lock];
    [FastySessions() removeAllObjects];
    [FastySessionLock() unlock];
}

#pragma mark - 图与几何

CGImageRef FastyReadImageAtPath(NSString *path) {
    if (!path.length) {
        return NULL;
    }
    CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], NULL);
    if (!source) {
        return NULL;
    }
    CGImageRef image = CGImageSourceCreateImageAtIndex(
        source, 0, (__bridge CFDictionaryRef)@{(__bridge NSString *)kCGImageSourceShouldCacheImmediately : @YES});
    CFRelease(source);
    return image;
}

BOOL FastyWriteCGImagePNG(CGImageRef image, NSString *path) {
    if (!image || !path.length) {
        return NO;
    }
    NSURL *url = [NSURL fileURLWithPath:path];
    CGImageDestinationRef dest = CGImageDestinationCreateWithURL((__bridge CFURLRef)url, CFSTR("public.png"), 1, NULL);
    if (!dest) {
        return NO;
    }
    CGImageDestinationAddImage(dest, image, NULL);
    BOOL ok = CGImageDestinationFinalize(dest);
    CFRelease(dest);
    return ok;
}

NSScreen *FastyScreenUnderMouse(void) {
    NSPoint mouse = NSEvent.mouseLocation;
    for (NSScreen *screen in NSScreen.screens) {
        if (NSPointInRect(mouse, screen.frame)) {
            return screen;
        }
    }
    return NSScreen.mainScreen ?: NSScreen.screens.firstObject;
}

NSRect FastyFitRectOnScreen(NSSize pointSize, NSScreen *screen) {
    NSScreen *target = screen ?: NSScreen.mainScreen;
    NSRect visible = target ? target.visibleFrame : NSMakeRect(0, 0, 1440, 900);
    CGFloat maxW = visible.size.width * 0.85;
    CGFloat maxH = visible.size.height * 0.85;
    CGFloat fit = MIN(1.0, MIN(maxW / MAX(pointSize.width, 1.0), maxH / MAX(pointSize.height, 1.0)));
    CGFloat width = MAX(1.0, pointSize.width * fit);
    CGFloat height = MAX(1.0, pointSize.height * fit);
    return NSMakeRect(round(NSMidX(visible) - width / 2.0),
                      round(NSMidY(visible) - height / 2.0),
                      round(width), round(height));
}

#pragma mark - 屏幕捕获

/// 若尺寸不一致则重绘到目标像素（兜底；正常路径按 backing 直接捕获）。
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
    CGContextRef ctx = CGBitmapContextCreate(NULL, width, height, 8, 0, space,
                                            kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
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

/// 捕获指定显示器静帧；返回 +1 的 CGImage（调用方 CGImageRelease）。失败返回 NULL。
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

/// 逐屏采集静帧（后台线程调用）。返回采集成功的屏幕条目。
static NSArray<FastyCaptureScreen *> *FastyCaptureScreens(void) {
    NSMutableArray<FastyCaptureScreen *> *screens = [NSMutableArray array];
    FastyRunOnMainSync(^{
        if (NSScreen.screens.count == 0) {
            return;
        }
        for (NSScreen *screen in NSScreen.screens) {
            NSNumber *displayNumber = screen.deviceDescription[@"NSScreenNumber"];
            if (!displayNumber) {
                continue;
            }
            FastyCaptureScreen *entry = [FastyCaptureScreen new];
            entry.displayID = (CGDirectDisplayID)displayNumber.unsignedIntValue;
            entry.screen = screen;
            entry.frame = screen.frame;
            [screens addObject:entry];
        }
    });
    NSMutableArray<FastyCaptureScreen *> *ready = [NSMutableArray array];
    for (FastyCaptureScreen *entry in screens) {
        CGFloat scale = FastyScreenBackingScale(entry.screen);
        size_t pixelW = (size_t)MAX(1, lround(entry.frame.size.width * scale));
        size_t pixelH = (size_t)MAX(1, lround(entry.frame.size.height * scale));
        entry.image = FastyCaptureDisplayImage(entry.displayID, pixelW, pixelH);
        if (entry.image) {
            [ready addObject:entry];
        }
    }
    return ready;
}

#pragma mark - 合成与交付

/// 合成当前标注（不落盘）；返回新图 +1（失败 NULL）。
CGImageRef FastyComposeSessionImage(FastyCaptureSession *session) {
    CGImageRef base = [session baseImage];
    if (!base) {
        return NULL;
    }
    CGSize basePixels = CGSizeMake(CGImageGetWidth(base), CGImageGetHeight(base));
    CGSize pointSize = session.selection.size;
    CGImageRef composed = FastyAnnotRender(base, session.annotations, pointSize, basePixels, YES);
    CGImageRelease(base);
    return composed;
}

/// 合成并写入会话产物路径；返回新图 +1（失败 NULL）。
CGImageRef FastyComposeAndWriteSession(FastyCaptureSession *session) {
    CGImageRef composed = FastyComposeSessionImage(session);
    if (!composed) {
        return NULL;
    }
    if (session.outputPath.length && !FastyWriteCGImagePNG(composed, session.outputPath)) {
        FastyCaptureLog(@"写盘失败 path=%@", session.outputPath);
    }
    return composed;
}

/// 交付后把会话收缩为「一张成图」：静帧释放、标注清空，
/// 让浮窗卡片再次进入时在原图上继续编辑（对齐 jietu restoredImage 语义）。
void FastyShrinkSessionToImage(FastyCaptureSession *session, CGImageRef image) {
    if (!session || !image) {
        return;
    }
    FastyCaptureScreen *origin = [session selectionScreenEntry];
    FastyCaptureScreen *flat = [FastyCaptureScreen new];
    flat.displayID = origin.displayID;
    flat.screen = origin.screen;
    flat.frame = session.selection;
    flat.image = CGImageRetain(image);

    [session.screens removeAllObjects];
    [session.screens addObject:flat];
    session.selectionScreen = 0;
    session.selection = flat.frame;
    [session.annotations removeAllObjects];
    [session.undoStack removeAllObjects];
    [session.redoStack removeAllObjects];
    session.nextCounter = 1;
    session.restored = YES;
    session.allowsCrop = YES;
    session.dimsBackdrop = NO;
}

/// 会话是否还有可交付内容（选区 + 底图都在）。
BOOL FastySessionHasContent(FastyCaptureSession *session) {
    if (NSIsEmptyRect(session.selection) || session.selectionScreen < 0) {
        return NO;
    }
    CGImageRef base = [session baseImage];
    if (!base) {
        return NO;
    }
    CGImageRelease(base);
    return YES;
}

static void FastyFillOutputRect(FastyCaptureSession *session,
                                double *out_x, double *out_y, double *out_w, double *out_h) {
    if (!out_x || !out_y || !out_w || !out_h) {
        return;
    }
    *out_x = session.selection.origin.x;
    *out_y = session.selection.origin.y;
    *out_w = session.selection.size.width;
    *out_h = session.selection.size.height;
}

#pragma mark - C ABI

/// 解析并注入工具栏文案（无内容时保持上一次 / 内置中文）。
static void FastyApplyAnnotLabels(const char *labelsJson) {
    if (!labelsJson) {
        return;
    }
    NSData *data = [[NSString stringWithUTF8String:labelsJson] dataUsingEncoding:NSUTF8StringEncoding];
    NSDictionary *labels = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
    if ([labels isKindOfClass:NSDictionary.class]) {
        FastySetAnnotLabels(labels);
    }
}

int fasty_capture_overlay(const char *outputPath,
                          int mode,
                          const char *identifier,
                          const char *labelsJson,
                          FastyCaptureCallback callback,
                          double *out_x,
                          double *out_y,
                          double *out_w,
                          double *out_h) {
    @autoreleasepool {
        if (!outputPath) {
            return 2;
        }
        NSString *path = [NSString stringWithUTF8String:outputPath];
        if (!path.length) {
            return 2;
        }
        NSString *sessionId = identifier ? [NSString stringWithUTF8String:identifier] : nil;
        FastyApplyAnnotLabels(labelsJson);

        FastyCaptureSession *session = [FastyCaptureSession new];
        session.identifier = sessionId;
        session.outputPath = path;
        session.callback = callback;
        session.windowOnly = mode == FASTY_CAPTURE_MODE_WINDOW;
        session.allowsCrop = NO;

        NSArray<FastyCaptureScreen *> *screens = FastyCaptureScreens();
        if (screens.count == 0) {
            FastyCaptureLog(@"静帧捕获失败（权限或显示器不可用）");
            return 2;
        }
        [session.screens addObjectsFromArray:screens];

        // 全屏：鼠标所在显示器整屏即选区，直接进原地标注。
        BOOL startAnnotating = NO;
        if (mode == FASTY_CAPTURE_MODE_FULLSCREEN) {
            __block NSScreen *underMouse = nil;
            FastyRunOnMainSync(^{
                underMouse = FastyScreenUnderMouse();
            });
            NSInteger index = -1;
            for (NSUInteger i = 0; i < session.screens.count; i++) {
                FastyCaptureScreen *entry = session.screens[i];
                if (underMouse && [entry.screen isEqual:underMouse]) {
                    index = (NSInteger)i;
                    break;
                }
            }
            if (index < 0) {
                index = (NSInteger)session.screens.count - 1;
            }
            FastyCaptureScreen *entry = session.screens[(NSUInteger)index];
            session.selectionScreen = index;
            session.selection = entry.frame;
            startAnnotating = YES;
        }

        int status = FastyRunCaptureOverlay(session, startAnnotating);
        if (status != 0) {
            FastyCaptureSessionRemove(sessionId);
            return status;
        }
        if (![[NSFileManager defaultManager] fileExistsAtPath:path]) {
            FastyCaptureLog(@"确认后未找到产物文件：%@", path);
            FastyCaptureSessionRemove(sessionId);
            return 2;
        }
        FastyFillOutputRect(session, out_x, out_y, out_w, out_h);
        if (sessionId.length) {
            FastyCaptureSessionRegister(session);
        }
        return 0;
    }
}

int fasty_capture_session_edit(const char *identifier) {
    if (!identifier) {
        return 2;
    }
    NSString *sessionId = [NSString stringWithUTF8String:identifier];
    FastyCaptureSession *session = FastyCaptureSessionGet(sessionId);
    if (!session) {
        FastyCaptureLog(@"会话不存在，无法重进编辑 id=%@", sessionId);
        return 2;
    }
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        @autoreleasepool {
            int status = FastyRunCaptureOverlay(session, YES);
            FastyCaptureLog(@"重进编辑结束 status=%d id=%@", status, sessionId);
            if (status == 0) {
                // 产物已覆盖原路径：通知浮窗刷新预览，并由 Rust 侧同步历史与剪贴板。
                FastyNotifyOverlayUpdated(sessionId);
            } else {
                // 取消：把编辑期间停用的卡片（计时 / 键盘 / 点击）还回来。
                FastyNotifyOverlayResumed(sessionId);
            }
        }
    });
    return 0;
}

void fasty_capture_session_release(const char *identifier) {
    if (!identifier) {
        return;
    }
    FastyCaptureSessionRemove([NSString stringWithUTF8String:identifier]);
}

void fasty_capture_session_release_all(void) {
    FastyCaptureSessionRemoveAll();
}

int fasty_capture_annotate_file(const char *inputPath,
                                const char *outputPath,
                                const char *identifier,
                                const char *labelsJson,
                                const double *anchorRect,
                                FastyCaptureCallback callback) {
    if (!inputPath || !outputPath) {
        return 2;
    }
    FastyApplyAnnotLabels(labelsJson);
    NSString *source = [NSString stringWithUTF8String:inputPath];
    NSString *target = [NSString stringWithUTF8String:outputPath];
    NSString *sessionId = identifier ? [NSString stringWithUTF8String:identifier] : nil;
    CGImageRef image = FastyReadImageAtPath(source);
    if (!image) {
        if (callback) {
            callback(sessionId.UTF8String, "failed", NULL);
        }
        return 2;
    }
    CGSize pixels = CGSizeMake(CGImageGetWidth(image), CGImageGetHeight(image));
    // 钉图重编辑：调用方给出画面矩形，遮罩就按它原位铺开
    BOOL hasAnchor = anchorRect && anchorRect[2] >= 1.0 && anchorRect[3] >= 1.0;
    NSRect anchor = hasAnchor
        ? NSMakeRect(anchorRect[0], anchorRect[1], anchorRect[2], anchorRect[3])
        : NSZeroRect;

    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        @autoreleasepool {
            __block NSRect frame = anchor;
            __block NSScreen *screen = nil;
            __block CGFloat scale = 2.0;
            FastyRunOnMainSync(^{
                screen = FastyScreenUnderMouse();
                scale = screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 2.0;
                if (!hasAnchor) {
                    frame = FastyFitRectOnScreen(NSMakeSize(pixels.width / scale, pixels.height / scale),
                                                 screen);
                }
            });

            FastyCaptureSession *session = [FastyCaptureSession new];
            session.identifier = sessionId;
            session.outputPath = target;
            session.callback = callback;
            session.restored = YES;
            session.allowsCrop = YES;
            session.dimsBackdrop = NO;
            FastyCaptureScreen *entry = [FastyCaptureScreen new];
            entry.screen = screen;
            entry.frame = frame;
            entry.image = image; // 交给会话持有
            [session.screens addObject:entry];
            session.selectionScreen = 0;
            session.selection = frame;

            int status = FastyRunCaptureOverlay(session, YES);
            FastyCaptureLog(@"已有图片标注结束 status=%d out=%@", status, status == 0 ? target : @"-");
            if (callback) {
                callback(sessionId.UTF8String, status == 0 ? "done" : "cancelled",
                         status == 0 ? target.UTF8String : NULL);
            }
        }
    });
    return 0;
}
