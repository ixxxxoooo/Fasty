// @author ixxxxoooo
// 单帧捕获直接使用 ScreenCaptureKit。此函数仅允许在后台工作线程调用。
#import <AppKit/AppKit.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <ImageIO/ImageIO.h>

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

// 捕获指定显示器整屏并返回内存 CGImageRef（已 retain），供原生覆盖层零磁盘使用。
// 返回 NULL 表示失败或 SCK 不可用。调用方需用 fasty_image_release 释放。
void *fasty_capture_display_image(uint32_t displayID) {
    @autoreleasepool {
        if (@available(macOS 14.0, *)) {
            dispatch_semaphore_t done = dispatch_semaphore_create(0);
            __block CGImageRef result = NULL;
            [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES
                completionHandler:^(SCShareableContent *content, NSError *error) {
                SCDisplay *target = nil;
                for (SCDisplay *display in content.displays)
                    if (display.displayID == displayID) { target = display; break; }
                if (!target || error) { dispatch_semaphore_signal(done); return; }
                SCContentFilter *filter = [[SCContentFilter alloc] initWithDisplay:target excludingWindows:@[]];
                SCStreamConfiguration *config = [SCStreamConfiguration new];
                config.width = CGDisplayPixelsWide(displayID);
                config.height = CGDisplayPixelsHigh(displayID);
                config.showsCursor = NO;
                [SCScreenshotManager captureImageWithFilter:filter configuration:config
                    completionHandler:^(CGImageRef image, NSError *captureError) {
                    if (image && !captureError)
                        result = CGImageRetain(image);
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

void fasty_image_release(void *image) {
    if (image) CGImageRelease((CGImageRef)image);
}

// 将窗口帧列表写为 JSON 文件。坐标以 target 显示器的物理像素、左上角原点表示。
// 返回 0 成功；1 SCK 不可用；2 失败/超时。
int fasty_get_window_frames(const char *outputJsonPath, uint32_t displayID) {
    @autoreleasepool {
        if (@available(macOS 14.0, *)) {
            NSString *path = [NSString stringWithUTF8String:outputJsonPath];
            dispatch_semaphore_t done = dispatch_semaphore_create(0);
            __block int status = 2;
            [SCShareableContent getShareableContentExcludingDesktopWindows:NO onScreenWindowsOnly:YES
                completionHandler:^(SCShareableContent *content, NSError *error) {
                if (error || !content) { dispatch_semaphore_signal(done); return; }
                SCDisplay *target = nil;
                for (SCDisplay *d in content.displays) if (d.displayID == displayID) { target = d; break; }
                if (!target) { dispatch_semaphore_signal(done); return; }
                CGRect df = target.frame;
                CGFloat scale = CGDisplayPixelsWide(displayID) / MAX(1, df.size.width);
                NSMutableArray *frames = [NSMutableArray new];
                NSMutableArray<NSString *> *seen = [NSMutableArray new];
                for (SCWindow *w in content.windows) {
                    if (!w.isOnScreen || w.title.length == 0) continue;
                    CGRect wf = w.frame;
                    if (!CGRectIntersectsRect(wf, df)) continue;
                    NSString *owner = w.owningApplication.bundleIdentifier ?: @"";
                    // 过滤 Fasty 自家窗口（覆盖层 / 编辑器 / 钉图等）
                    if ([owner hasPrefix:@"com.ixxxxoooo.fasty"]) continue;
                    NSString *key = [NSString stringWithFormat:@"%@|%@", owner, w.title];
                    if ([seen containsObject:key]) continue;
                    [seen addObject:key];
                    CGFloat localX = (wf.origin.x - df.origin.x) * scale;
                    CGFloat localTopY = (df.size.height - (wf.origin.y + wf.size.height - df.origin.y)) * scale;
                    [frames addObject:@{
                        @"app": w.owningApplication.applicationName ?: @"",
                        @"title": w.title ?: @"",
                        @"x": @(localX),
                        @"y": @(localTopY),
                        @"w": @(wf.size.width * scale),
                        @"h": @(wf.size.height * scale),
                    }];
                }
                NSData *data = [NSJSONSerialization dataWithJSONObject:frames options:0 error:nil];
                if (data) [data writeToFile:path atomically:YES];
                status = data ? 0 : 2;
                dispatch_semaphore_signal(done);
            }];
            if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 10 * NSEC_PER_SEC)) != 0) return 2;
            return status;
        }
        return 1;
    }
}
