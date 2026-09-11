// @author ixxxxoooo
// 单帧捕获直接使用 ScreenCaptureKit。此函数仅允许在后台工作线程调用。
#import <AppKit/AppKit.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <ImageIO/ImageIO.h>
#import <CoreImage/CoreImage.h>
#import <CoreVideo/CoreVideo.h>

// 返回光标所在显示器的 CGDirectDisplayID（失败回退主屏）。
uint32_t fasty_display_id_under_cursor(void) {
    CGEventRef event = CGEventCreate(NULL);
    CGPoint point = event ? CGEventGetLocation(event) : CGPointZero;
    if (event) CFRelease(event);
    CGDirectDisplayID displayID = CGMainDisplayID();
    uint32_t count = 0;
    CGGetDisplaysWithPoint(point, 1, &displayID, &count);
    if (!count) displayID = CGMainDisplayID();
    return (uint32_t)displayID;
}

/// 按 CGDirectDisplayID 找到对应 NSScreen（用于取逻辑尺寸与 backingScale）
static NSScreen *screen_for_display(uint32_t displayID) {
    for (NSScreen *screen in NSScreen.screens) {
        NSNumber *num = screen.deviceDescription[@"NSScreenNumber"];
        if (num && num.unsignedIntValue == displayID)
            return screen;
    }
    return NSScreen.mainScreen;
}

/// 将任意色域（含 HDR）CGImage 烘焙为 sRGB 8-bit。返回新 retain 的图。
/// 只用 Bitmap 直绘（不经 createCGImage / contextWithCGContext），避免上下颠倒。
static CGImageRef copy_image_as_srgb(CGImageRef image) {
    if (!image)
        return NULL;
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    if (w == 0 || h == 0)
        return NULL;
    CGColorSpaceRef srgb = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    if (!srgb)
        srgb = CGColorSpaceCreateDeviceRGB();
    size_t bpr = w * 4;
    CGContextRef bitmap = CGBitmapContextCreate(
        NULL, w, h, 8, bpr, srgb,
        (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGImageRef out = NULL;
    if (bitmap) {
        CGContextSetBlendMode(bitmap, kCGBlendModeCopy);
        CGContextSetInterpolationQuality(bitmap, kCGInterpolationHigh);
        // ColorSync 会把 HDR/宽色域烘焙进 sRGB；禁止额外 ScaleCTM
        CGContextDrawImage(bitmap, CGRectMake(0, 0, w, h), image);
        out = CGBitmapContextCreateImage(bitmap);
        CGContextRelease(bitmap);
    }
    CGColorSpaceRelease(srgb);
    return out;
}

static int capture_display_at_path(uint32_t displayID, const char *outputPath) {
    @autoreleasepool {
        if (@available(macOS 14.0, *)) {
            NSString *path = [NSString stringWithUTF8String:outputPath];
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

int fasty_capture_display(const char *outputPath) {
    return capture_display_at_path(fasty_display_id_under_cursor(), outputPath);
}

int fasty_capture_display_at(const char *outputPath, uint32_t displayID) {
    return capture_display_at_path(displayID, outputPath);
}

// 单次捕获指定显示器整屏为内存 CGImageRef（已 retain，sRGB 8-bit）。返回 NULL 表示失败。
static CGImageRef capture_display_image_once(uint32_t displayID) {
    @autoreleasepool {
        if (@available(macOS 14.0, *)) {
            dispatch_semaphore_t done = dispatch_semaphore_create(0);
            __block CGImageRef result = NULL;
            NSScreen *screen = screen_for_display(displayID);
            CGFloat backing = screen && screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 2.0;
            // 与覆盖层窗口逻辑尺寸对齐：points × backingScale，避免尺寸/色域错位导致“黑屏”
            size_t capW = screen ? (size_t)llround(screen.frame.size.width * backing) : (size_t)CGDisplayPixelsWide(displayID);
            size_t capH = screen ? (size_t)llround(screen.frame.size.height * backing) : (size_t)CGDisplayPixelsHigh(displayID);
            if (capW < 1) capW = (size_t)CGDisplayPixelsWide(displayID);
            if (capH < 1) capH = (size_t)CGDisplayPixelsHigh(displayID);
            NSLog(@"FastyOverlay: capture config display=%u screen=%@ backing=%.2f cap=%zux%zu",
                  displayID, NSStringFromRect(screen.frame), (double)backing, capW, capH);
            [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES
                completionHandler:^(SCShareableContent *content, NSError *error) {
                SCDisplay *target = nil;
                for (SCDisplay *display in content.displays)
                    if (display.displayID == displayID) { target = display; break; }
                if (!target || error) {
                    NSLog(@"FastyOverlay: SCK content error=%@", error);
                    dispatch_semaphore_signal(done);
                    return;
                }
                SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:target excludingWindows:@[]];
                SCStreamConfiguration *config = [SCStreamConfiguration new];
                config.width = capW;
                config.height = capH;
                config.showsCursor = NO;
                config.pixelFormat = kCVPixelFormatType_32BGRA;
                [SCScreenshotManager captureImageWithFilter:filter configuration:config
                    completionHandler:^(CGImageRef image, NSError *captureError) {
                    if (image && !captureError) {
                        CGImageRef srgb = copy_image_as_srgb(image);
                        result = srgb ? srgb : CGImageRetain(image);
                    } else {
                        NSLog(@"FastyOverlay: SCK capture error=%@", captureError);
                    }
                    dispatch_semaphore_signal(done);
                }];
            }];
            if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 15 * NSEC_PER_SEC)) != 0)
                return NULL;
            return result;
        }
        return NULL;
    }
}

// 采样判断图像是否近全黑（无屏幕录制权限或捕获时序异常时 SCK 会返回黑帧）
static BOOL image_looks_blank(CGImageRef image) {
    if (!image)
        return YES;
    const size_t N = 24;
    unsigned char buf[24 * 24 * 4];
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(buf, N, N, 8, N * 4, space,
                                             (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx)
        return NO;
    CGContextDrawImage(ctx, CGRectMake(0, 0, N, N), image);
    CGContextRelease(ctx);
    unsigned int maxValue = 0;
    for (size_t i = 0; i < N * N * 4; i += 4) {
        unsigned int value = buf[i] + buf[i + 1] + buf[i + 2];
        if (value > maxValue)
            maxValue = value;
    }
    return maxValue < 24;
}

// 捕获指定显示器整屏并返回内存 CGImageRef（已 retain），供原生覆盖层零磁盘使用。
// 黑帧自动重试；仍失败返回 NULL（通常为屏幕录制权限缺失）。调用方需用 fasty_image_release 释放。
void *fasty_capture_display_image(uint32_t displayID) {
    NSLog(@"FastyOverlay: capture_display_image displayID=%u", displayID);
    for (int attempt = 0; attempt < 3; attempt++) {
        CGImageRef image = capture_display_image_once(displayID);
        if (!image) {
            NSLog(@"FastyOverlay: capture attempt %d returned NULL", attempt + 1);
            return NULL;
        }
        size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
        BOOL blank = image_looks_blank(image);
        NSLog(@"FastyOverlay: capture attempt %d size=%zux%zu blank=%d", attempt + 1, w, h, (int)blank);
        if (!blank)
            return image;
        CGImageRelease(image);
        [NSThread sleepForTimeInterval:0.08];
    }
    NSLog(@"FastyOverlay: capture failed after blank retries (check Screen Recording permission)");
    return NULL;
}

void fasty_image_release(void *image) {
    if (image) CGImageRelease((CGImageRef)image);
}

/// Quartz 全局矩形 → 捕获图物理像素（顶左原点），与 overlay 的 sf / 像素尺寸对齐
static CGRect quartz_rect_to_capture_pixels(CGRect wf, CGRect displayQuartz, CGFloat pixelW, CGFloat pixelH) {
    if (displayQuartz.size.width < 1 || displayQuartz.size.height < 1)
        return CGRectZero;
    CGFloat sx = pixelW / displayQuartz.size.width;
    CGFloat sy = pixelH / displayQuartz.size.height;
    CGFloat localX = (wf.origin.x - displayQuartz.origin.x) * sx;
    // Quartz 原点在左下 → 图像顶左
    CGFloat localTopY = (displayQuartz.size.height - (wf.origin.y - displayQuartz.origin.y + wf.size.height)) * sy;
    CGFloat localW = wf.size.width * sx;
    CGFloat localH = wf.size.height * sy;
    return CGRectMake(localX, localTopY, localW, localH);
}

// 收集窗口帧并返回 JSON 字符串（malloc，调用方用 fasty_free_string 释放）。
// 坐标：目标显示器捕获图物理像素、左上角原点（与覆盖层选区一致）。
char *fasty_get_window_frames(uint32_t displayID) {
    @autoreleasepool {
        NSScreen *screen = screen_for_display(displayID);
        if (!screen)
            return strdup("[]");
        NSRect screenFrame = screen.frame; // AppKit 点
        CGFloat backing = screen.backingScaleFactor > 0 ? screen.backingScaleFactor : 1.0;
        // 与 capture_display_image_once 相同的像素尺寸
        CGFloat pixelW = screenFrame.size.width * backing;
        CGFloat pixelH = screenFrame.size.height * backing;
        if (pixelW < 1) pixelW = (CGFloat)CGDisplayPixelsWide(displayID);
        if (pixelH < 1) pixelH = (CGFloat)CGDisplayPixelsHigh(displayID);

        // 显示器 Quartz 全局矩形（与 CGWindow bounds 同一坐标系）
        CGRect displayQuartz = CGDisplayBounds(displayID);
        if (displayQuartz.size.width < 1 || displayQuartz.size.height < 1) {
            // 回退：用 NSScreen 推近似 Quartz 框（主屏通常一致）
            displayQuartz = NSRectToCGRect(screenFrame);
        }

        pid_t selfPid = [[NSProcessInfo processInfo] processIdentifier];
        NSMutableArray *frames = [NSMutableArray new];
        NSMutableSet<NSNumber *> *seenIds = [NSMutableSet new];

        CFArrayRef infoList = CGWindowListCopyWindowInfo(
            kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements,
            kCGNullWindowID);
        if (!infoList) {
            NSLog(@"FastyOverlay: window frames CGWindowList empty");
            return strdup("[]");
        }

        CFIndex count = CFArrayGetCount(infoList);
        for (CFIndex i = 0; i < count; i++) {
            NSDictionary *info = (__bridge NSDictionary *)CFArrayGetValueAtIndex(infoList, i);
            NSNumber *winId = info[(id)kCGWindowNumber];
            if (!winId || [seenIds containsObject:winId])
                continue;

            // 跳过本进程（覆盖层 / 钉图 / 编辑器）
            NSNumber *ownerPid = info[(id)kCGWindowOwnerPID];
            if (ownerPid && ownerPid.intValue == selfPid)
                continue;

            // 普通窗口层：排除桌面图标（负层）与过高系统层
            NSNumber *layer = info[(id)kCGWindowLayer];
            NSInteger layerVal = layer ? layer.integerValue : 0;
            if (layerVal < 0 || layerVal > 25)
                continue;

            // 透明度过低
            NSNumber *alpha = info[(id)kCGWindowAlpha];
            if (alpha && alpha.doubleValue < 0.05)
                continue;

            NSDictionary *bounds = info[(id)kCGWindowBounds];
            if (![bounds isKindOfClass:NSDictionary.class])
                continue;
            CGRect wf = CGRectMake([bounds[@"X"] doubleValue], [bounds[@"Y"] doubleValue],
                                   [bounds[@"Width"] doubleValue], [bounds[@"Height"] doubleValue]);
            if (wf.size.width < 32 || wf.size.height < 32)
                continue;
            if (!CGRectIntersectsRect(wf, displayQuartz))
                continue;

            // 与显示器相交区域（避免跨屏窗口整框过大）
            CGRect clipped = CGRectIntersection(wf, displayQuartz);
            if (clipped.size.width < 32 || clipped.size.height < 32)
                continue;

            CGRect local = quartz_rect_to_capture_pixels(clipped, displayQuartz, pixelW, pixelH);
            // 夹到图像内
            local = CGRectIntersection(local, CGRectMake(0, 0, pixelW, pixelH));
            if (local.size.width < 8 || local.size.height < 8)
                continue;

            NSString *owner = info[(id)kCGWindowOwnerName] ?: @"";
            NSString *title = info[(id)kCGWindowName] ?: @"";
            // 不再因空标题跳过（大量真实窗口标题为空）；展示名用 App 名兜底
            NSString *label = title.length > 0 ? title : owner;
            if (label.length == 0)
                label = @"窗口";

            [seenIds addObject:winId];
            [frames addObject:@{
                @"id": winId,
                @"app": owner,
                @"title": label,
                @"x": @(local.origin.x),
                @"y": @(local.origin.y),
                @"w": @(local.size.width),
                @"h": @(local.size.height),
            }];
        }
        CFRelease(infoList);

        // 保持 CGWindowList 前后顺序（前→后），命中时取最上层
        NSLog(@"FastyOverlay: window frames count=%lu display=%u px=%.0fx%.0f backing=%.2f",
              (unsigned long)frames.count, displayID, pixelW, pixelH, (double)backing);

        NSData *payload = [NSJSONSerialization dataWithJSONObject:frames options:0 error:nil];
        if (!payload)
            return strdup("[]");
        NSString *json = [[NSString alloc] initWithData:payload encoding:NSUTF8StringEncoding];
        return json ? strdup(json.UTF8String) : strdup("[]");
    }
}

// 释放 fasty_get_window_frames 返回的字符串
void fasty_free_string(char *value) {
    if (value)
        free(value);
}
