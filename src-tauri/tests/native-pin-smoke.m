// @author ixxxxoooo
// 使用合成图片验证真实 AppKit 窗口、坐标和关闭回收，不截取用户桌面。
#import "../native/image-pin.h"
extern void *fasty_pin_load(const char *path);
extern int fasty_pin_show(const char *, void *, void *, FastyPinCallback);
extern void fasty_pin_close(const char *);
extern void fasty_pin_update(const char *, const char *);
static int closed = 0;
static void callback(const char *identifier, const char *action) {
    (void)identifier;
    if (strcmp(action, "closed") == 0) closed++;
}
static void spin(void) { [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]]; }
int main(int argc, char **argv) {
    if (argc != 2) return 2;
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        [NSApp finishLaunching];
        NSDictionary *labels = @{@"title":@"Fasty Native Pin Verification", @"copy":@"Copy", @"edit":@"Edit", @"ocr":@"OCR", @"close":@"Close", @"busy":@"Recognizing", @"empty":@"No text", @"error":@"Failed", @"editError":@"Edit failed", @"dismiss":@"Close results"};
        NSWindow *source = [[NSWindow alloc] initWithContentRect:NSMakeRect(100, 100, 800, 500) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:NO];
        for (int index = 0; index < 2; index++) {
            @autoreleasepool {
                NSString *identifier = [NSString stringWithFormat:@"native-smoke-%d", index];
                NSMutableDictionary *options = [@{@"id":identifier, @"labels":labels} mutableCopy];
                if (index) options[@"anchor"] = @{@"x":@20,@"y":@30,@"width":@400,@"height":@96};
                NSString *json = [[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:options options:0 error:nil] encoding:NSUTF8StringEncoding];
                CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
                void *image = fasty_pin_load(argv[1]);
                NSCAssert(image != NULL, @"Fixture must decode");
                NSCAssert(fasty_pin_show(json.UTF8String, image, (__bridge void *)source, callback) == 0, @"Panel must open");
                FastyPinController *owner = FastyPins[identifier];
                NSCAssert(owner.window.visible, @"Panel must be visible");
                NSCAssert([owner.imageView isKindOfClass:NSImageView.class], @"Native image view required");
                NSCAssert(owner.imageView.image.size.width == 2000, @"Original pixels retained");
                if (index) {
                    NSCAssert(fabs(owner.window.frame.origin.x - 120) < 1, @"Anchor X");
                    NSCAssert(fabs(owner.window.frame.origin.y - 474) < 1, @"Anchor Y");
                    double fx = 0, fy = 0, fw = 0, fh = 0;
                    extern int fasty_pin_content_frame(const char *, double *, double *, double *, double *);
                    NSCAssert(fasty_pin_content_frame(identifier.UTF8String, &fx, &fy, &fw, &fh) == 1, @"Content frame");
                    NSCAssert(fabs(fx - 120) < 1 && fabs(fw - 400) < 1, @"Content frame matches image");
                }
                printf("native_pin_decode_create_ms=%.2f\n", (CFAbsoluteTimeGetCurrent()-start)*1000);
                owner.textScroll.hidden = NO;
                fasty_pin_update(identifier.UTF8String, "{\"text\":\"Synthetic OCR text\",\"blocks\":[{\"text\":\"Synthetic\",\"x\":50,\"y\":124,\"width\":100,\"height\":80}]}");
                NSCAssert([owner.textView.string isEqualToString:@"Synthetic OCR text"], @"OCR result displayed");
                NSCAssert(owner.blocks.count == 1, @"OCR blocks retained");
                NSCAssert(owner.contextMenu.numberOfItems == 4, @"Native context actions");
                NSButton *dismiss = [NSButton new]; dismiss.identifier = @"dismiss";
                [owner performAction:dismiss];
                NSCAssert(owner.textScroll.hidden, @"OCR can be dismissed");
                owner.textScroll.hidden = NO;
                NSCAssert(owner.toolbar.hidden, @"Toolbar is hidden until hovered");
                owner.toolbar.hidden = NO;
                NSRect beforeWheel = owner.window.frame;
                CGEventRef scroll = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 1, 12);
                [(FastyPinImageView *)owner.imageView scrollWheel:[NSEvent eventWithCGEvent:scroll]];
                CFRelease(scroll);
                NSCAssert(owner.window.frame.size.width != beforeWheel.size.width, @"Native wheel changes size");
                NSCAssert(fabs(owner.window.frame.size.width / owner.window.frame.size.height - 2000.0 / 480.0) < 0.02, @"Native wheel preserves aspect");
                [owner.window setFrame:NSMakeRect(100, 100, 800, 192) display:YES];
                spin();
                NSRect block = [(FastyPinImageView *)owner.imageView rectForBlock:owner.blocks[0]];
                NSCAssert(fabs(block.origin.x - 20) < 1, @"OCR scales with native image");
                if (index == 0) {
                    NSBitmapImageRep *bitmap = [owner.imageView bitmapImageRepForCachingDisplayInRect:owner.imageView.bounds];
                    [owner.imageView cacheDisplayInRect:owner.imageView.bounds toBitmapImageRep:bitmap];
                    [[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:@"/tmp/fasty-native-pin-smoke.png" atomically:YES];
                }
                fasty_pin_close(identifier.UTF8String); spin();
                NSCAssert(FastyPins.count == 0, @"Closed panel released");
            }
        }
        NSCAssert(closed == 2, @"Close callback once per panel");
        printf("native_pin_smoke=passed\n");
    }
    return 0;
}
