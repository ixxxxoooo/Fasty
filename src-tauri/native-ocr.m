// @author ixxxxoooo
// Vision 在应用进程内运行；调用方使用独立阻塞队列，避免占用 UI 线程。
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <AppKit/AppKit.h>

static NSDictionary *recognizeImage(CGImageRef image, NSArray<NSString *> *languages) {
    if (@available(macOS 10.15, *)) {
        VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        request.usesLanguageCorrection = YES;
        if (languages.count) request.recognitionLanguages = languages;
        dispatch_source_t timer = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_global_queue(QOS_CLASS_UTILITY, 0));
        dispatch_source_set_timer(timer, dispatch_time(DISPATCH_TIME_NOW, 12 * NSEC_PER_SEC), DISPATCH_TIME_FOREVER, 0);
        dispatch_source_set_event_handler(timer, ^{ [request cancel]; });
        dispatch_resume(timer);
        NSError *error = nil;
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
        BOOL succeeded = [handler performRequests:@[request] error:&error];
        dispatch_source_cancel(timer);
        if (!succeeded) {
            return @{ @"error": error.localizedDescription ?: @"Vision recognition failed" };
        }
        NSMutableArray *blocks = [NSMutableArray array];
        NSMutableArray *lines = [NSMutableArray array];
        CGFloat width = CGImageGetWidth(image), height = CGImageGetHeight(image);
        for (VNRecognizedTextObservation *observation in request.results) {
            VNRecognizedText *candidate = [[observation topCandidates:1] firstObject];
            if (!candidate) continue;
            CGRect box = observation.boundingBox;
            [lines addObject:candidate.string];
            [blocks addObject:@{ @"text": candidate.string, @"confidence": @(candidate.confidence),
                @"x": @(round(box.origin.x * width)), @"y": @(round((1 - CGRectGetMaxY(box)) * height)),
                @"width": @(round(box.size.width * width)), @"height": @(round(box.size.height * height)) }];
        }
        return @{ @"text": [lines componentsJoinedByString:@"\n"], @"blocks": blocks };
    }
    return @{ @"error": @"OCR requires macOS 10.15 or newer" };
}

// 返回独立分配的 UTF-8 JSON，Rust 必须调用 fasty_ocr_free 释放。
char *fasty_ocr_recognize(const char *path, const char *languages) {
    @autoreleasepool {
        @try {
            NSImage *image = [[NSImage alloc] initWithContentsOfFile:[NSString stringWithUTF8String:path]];
            CGImageRef cgImage = [image CGImageForProposedRect:NULL context:nil hints:nil];
            NSDictionary *result = cgImage ? recognizeImage(cgImage, [[NSString stringWithUTF8String:languages] componentsSeparatedByString:@","])
                : @{ @"error": @"Cannot decode image" };
            NSData *data = [NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
            NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
            return strdup((json ?: @"{\"error\":\"Cannot encode recognition result\"}").UTF8String);
        } @catch (NSException *exception) {
            return strdup("{\"error\":\"Native OCR exception\"}");
        }
    }
}

void fasty_ocr_free(char *result) { free(result); }

// 真正执行中英识别，触发 Vision 首次模型与框架加载。
void fasty_ocr_warmup(void) {
    @autoreleasepool {
        if (@available(macOS 10.15, *)) {
            @try {
                NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
                    pixelsWide:640 pixelsHigh:96 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES
                    isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
                NSGraphicsContext *context = [NSGraphicsContext graphicsContextWithBitmapImageRep:bitmap];
                [NSGraphicsContext saveGraphicsState];
                [NSGraphicsContext setCurrentContext:context];
                [[NSColor whiteColor] setFill]; NSRectFill(NSMakeRect(0, 0, 640, 96));
                [@"Fasty 文字识别 123" drawAtPoint:NSMakePoint(10, 20)
                    withAttributes:@{ NSFontAttributeName: [NSFont systemFontOfSize:32], NSForegroundColorAttributeName: NSColor.blackColor }];
                [context flushGraphics];
                [NSGraphicsContext restoreGraphicsState];
                recognizeImage(bitmap.CGImage, @[@"zh-Hans", @"en"]);
            } @catch (NSException *exception) {
                NSLog(@"Fasty OCR warmup failed: %@", exception.name);
            }
        }
    }
}
