// @author ixxxxoooo
// 单帧捕获直接使用 ScreenCaptureKit。此函数仅允许在后台工作线程调用。
#import <AppKit/AppKit.h>
#import <ScreenCaptureKit/ScreenCaptureKit.h>
#import <ImageIO/ImageIO.h>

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
