// @author ixxxxoooo
// 原生图片面板：后台解码，主线程创建和展示；系统颜色随主题自动适配。
#import "image-pin.h"
#import <ImageIO/ImageIO.h>
#import <QuartzCore/QuartzCore.h>
NSMutableDictionary<NSString *, FastyPinController *> *FastyPins;
@interface FastyImagePanel : NSPanel @end
@implementation FastyImagePanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return NO; }
- (BOOL)performKeyEquivalent:(NSEvent *)event {
    if ((event.modifierFlags & NSEventModifierFlagCommand) && [event.charactersIgnoringModifiers isEqualToString:@"w"]) { [self close]; return YES; }
    return [super performKeyEquivalent:event];
}
- (void)cancelOperation:(id)sender { [self close]; }
@end

@implementation FastyPinController
- (void)windowWillClose:(NSNotification *)notification {
    if (self.callback) self.callback(self.identifier.UTF8String, "closed");
    NSString *identifier = self.identifier;
    dispatch_async(dispatch_get_main_queue(), ^{ [FastyPins removeObjectForKey:identifier]; });
}
- (void)windowDidResize:(NSNotification *)notification { [self layoutOverlays]; }
- (void)layoutOverlays {
    NSSize size = self.window.contentView.bounds.size;
    CGFloat toolbarWidth = MIN(150, size.width);
    self.toolbar.frame = NSMakeRect(size.width - toolbarWidth, MAX(0, size.height - 30), toolbarWidth, 28);
    CGFloat h = MIN(160, size.height * 0.5);
    self.textScroll.frame = NSMakeRect(0, 0, size.width, h);
    self.textView.minSize = NSMakeSize(size.width, h);
    self.textView.frame = NSMakeRect(0, 0, size.width, MAX(h, self.textView.frame.size.height));
    self.dismissTextButton.frame = NSMakeRect(MAX(0, size.width - 25), h, 25, 22);
    self.dismissTextButton.hidden = self.textScroll.hidden;
}
- (NSMenu *)contextMenu {
    NSMenu *menu = [NSMenu new];
    for (NSString *action in @[@"copy", @"edit", @"ocr", @"close"]) {
        NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:self.labels[action] ?: @"" action:@selector(menuAction:) keyEquivalent:@""];
        item.representedObject = action; item.target = self; [menu addItem:item];
    }
    return menu;
}
- (void)menuAction:(NSMenuItem *)item {
    NSButton *sender = [NSButton new]; sender.identifier = item.representedObject; [self performAction:sender];
}
- (void)performAction:(NSControl *)sender {
    NSString *action = sender.identifier;
    if ([action isEqualToString:@"close"]) { [self.window close]; return; }
    if ([action isEqualToString:@"dismiss"]) { self.textScroll.hidden = YES; self.dismissTextButton.hidden = YES; self.imageView.needsDisplay = YES; return; }
    if ([action isEqualToString:@"copy"]) {
        NSPasteboard *board = NSPasteboard.generalPasteboard;
        [board clearContents]; [board writeObjects:@[self.imageView.image]]; return;
    }
    if ([action isEqualToString:@"ocr"]) {
        if (self.recognizing) return;
        self.recognizing = YES; self.ocrButton.enabled = NO;
        self.textScroll.hidden = NO; self.blocks = @[]; [self.selected removeAllIndexes];
        self.textView.string = self.labels[@"busy"] ?: @""; [self layoutOverlays];
        self.imageView.needsDisplay = YES;
    }
    if ([action isEqualToString:@"edit"]) {
        if (self.editing) return;
        self.editing = YES; self.editButton.enabled = NO;
    }
    if (self.callback) self.callback(self.identifier.UTF8String, action.UTF8String);
}
- (void)copySelected {
    NSMutableArray *lines = [NSMutableArray new];
    [self.selected enumerateIndexesUsingBlock:^(NSUInteger index, BOOL *stop) {
        (void)stop;
        if (index < self.blocks.count) [lines addObject:self.blocks[index][@"text"] ?: @""];
    }];
    if (lines.count) {
        [NSPasteboard.generalPasteboard clearContents];
        [NSPasteboard.generalPasteboard setString:[lines componentsJoinedByString:@"\n"] forType:NSPasteboardTypeString];
    }
}
- (void)updateResult:(NSDictionary *)result {
    if (result[@"editError"]) {
        self.editing = NO; self.editButton.enabled = YES; self.textScroll.hidden = NO;
        self.textView.string = self.labels[@"editError"] ?: @"";
    } else {
        self.recognizing = NO; self.ocrButton.enabled = YES;
        NSString *text = result[@"text"];
        self.textView.string = result[@"error"] ? self.labels[@"error"] : (text.length ? text : self.labels[@"empty"]);
        self.blocks = result[@"blocks"] ?: @[];
    }
    [self layoutOverlays]; self.imageView.needsDisplay = YES;
}
@end

static NSButton *makeButton(FastyPinController *owner, NSString *action, NSString *symbol) {
    NSImage *icon;
    if (@available(macOS 11.0, *)) icon = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:owner.labels[action]];
    else icon = [NSImage imageNamed:NSImageNameActionTemplate];
    NSButton *button = [NSButton buttonWithImage:icon target:owner action:@selector(performAction:)];
    button.identifier = action; button.toolTip = owner.labels[action]; button.bezelStyle = NSBezelStyleRecessed;
    button.bordered = YES; button.translatesAutoresizingMaskIntoConstraints = NO;
    [button.widthAnchor constraintEqualToConstant:28].active = YES;
    return button;
}

// 返回独立 CGImage 引用，show 函数接管并释放；调用者需先验证文件大小及尺寸。
void *fasty_pin_load(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
        if (!source) return NULL;
        CGImageRef image = CGImageSourceCreateImageAtIndex(source, 0, (__bridge CFDictionaryRef)@{(__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES});
        CFRelease(source); return (void *)image;
    }
}
void fasty_pin_release(void *image) { if (image) CGImageRelease((CGImageRef)image); }

static NSRect initialFrame(NSDictionary *options, NSWindow *source, NSSize pixels) {
    NSScreen *screen = source.screen;
    if (!options[@"anchor"]) {
        for (NSScreen *candidate in NSScreen.screens) if (NSPointInRect(NSEvent.mouseLocation, candidate.frame)) { screen = candidate; break; }
    }
    screen = screen ?: NSScreen.mainScreen;
    NSDictionary *anchor = options[@"anchor"];
    if ([anchor isKindOfClass:NSDictionary.class] && source) {
        NSRect rect = NSMakeRect([anchor[@"x"] doubleValue], source.contentView.bounds.size.height - [anchor[@"y"] doubleValue] - [anchor[@"height"] doubleValue], [anchor[@"width"] doubleValue], [anchor[@"height"] doubleValue]);
        return [source convertRectToScreen:rect];
    }
    CGFloat scale = screen.backingScaleFactor ?: 1;
    NSSize size = NSMakeSize(pixels.width / scale, pixels.height / scale);
    CGFloat fit = MIN(1, MIN(screen.visibleFrame.size.width * 0.6 / size.width, screen.visibleFrame.size.height * 0.6 / size.height));
    size.width *= fit; size.height *= fit;
    // 保持比例，极小截图也可操作关闭/菜单。
    CGFloat minimum = MAX(1, 64 / MAX(size.width, 1)); size.width *= minimum; size.height *= minimum;
    return NSMakeRect(NSMidX(screen.visibleFrame) - size.width / 2, NSMidY(screen.visibleFrame) - size.height / 2, size.width, size.height);
}

int fasty_pin_show(const char *json, void *rawImage, void *sourceWindow, FastyPinCallback callback) {
    NSCAssert(NSThread.isMainThread, @"Native pins require the main thread");
    @autoreleasepool {
        CGImageRef image = (CGImageRef)rawImage;
        if (!image) return 1;
        @try {
            NSDictionary *options = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
            if (!options) { CGImageRelease(image); return 1; }
            NSSize pixels = NSMakeSize(CGImageGetWidth(image), CGImageGetHeight(image));
            NSImage *nsImage = [[NSImage alloc] initWithCGImage:image size:pixels];
            CGImageRelease(image); image = NULL;
            FastyPinController *owner = [FastyPinController new];
            owner.identifier = options[@"id"]; owner.labels = options[@"labels"]; owner.callback = callback;
            owner.blocks = @[]; owner.selected = [NSMutableIndexSet new];
            NSRect frame = initialFrame(options, (__bridge NSWindow *)sourceWindow, pixels);
            FastyImagePanel *panel = [[FastyImagePanel alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
            owner.window = panel; owner.baseWidth = frame.size.width; panel.delegate = owner;
            panel.title = owner.labels[@"title"] ?: @""; panel.releasedWhenClosed = NO;
            panel.opaque = NO; panel.backgroundColor = NSColor.clearColor; panel.hasShadow = YES;
            panel.level = NSFloatingWindowLevel; panel.hidesOnDeactivate = NO;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
            panel.contentAspectRatio = frame.size; panel.contentMinSize = NSMakeSize(64, 64 * frame.size.height / frame.size.width);
            FastyPinImageView *view = [[FastyPinImageView alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
            view.owner = owner; view.image = nsImage; view.imageScaling = NSImageScaleAxesIndependently;
            view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable; panel.contentView = view; owner.imageView = view;
            owner.toolbar = [NSStackView new]; owner.toolbar.hidden = YES; owner.toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal; owner.toolbar.spacing = 2;
            for (NSArray *item in @[@[@"copy", @"doc.on.doc"], @[@"edit", @"pencil"], @[@"ocr", @"text.viewfinder"], @[@"close", @"xmark"]]) {
                NSButton *button = makeButton(owner, item[0], item[1]); [owner.toolbar addArrangedSubview:button];
                if ([item[0] isEqualToString:@"ocr"]) owner.ocrButton = button;
                if ([item[0] isEqualToString:@"edit"]) owner.editButton = button;
            }
            [view addSubview:owner.toolbar];
            owner.textScroll = [NSScrollView new]; owner.textScroll.hasVerticalScroller = YES; owner.textScroll.drawsBackground = YES;
            owner.textScroll.backgroundColor = NSColor.textBackgroundColor; owner.textScroll.hidden = YES;
            owner.textView = [NSTextView new]; owner.textView.editable = NO; owner.textView.selectable = YES;
            owner.textView.font = [NSFont systemFontOfSize:13]; owner.textView.textColor = NSColor.textColor;
            owner.textView.backgroundColor = NSColor.textBackgroundColor;
            owner.textView.verticallyResizable = YES; owner.textView.horizontallyResizable = NO;
            owner.textView.autoresizingMask = NSViewWidthSizable; owner.textView.textContainer.widthTracksTextView = YES;
            owner.textScroll.documentView = owner.textView; [view addSubview:owner.textScroll];
            owner.dismissTextButton = makeButton(owner, @"dismiss", @"xmark"); [view addSubview:owner.dismissTextButton];
            [owner layoutOverlays];
            if (!FastyPins) FastyPins = [NSMutableDictionary new];
            FastyPins[owner.identifier] = owner;
            [panel orderFrontRegardless]; [view displayIfNeeded]; [CATransaction flush];
            return 0;
        } @catch (NSException *exception) {
            if (image) CGImageRelease(image);
            NSLog(@"Native pin creation failed: %@", exception.name); return 1;
        }
    }
}
void fasty_pin_close(const char *identifier) { [FastyPins[[NSString stringWithUTF8String:identifier]].window close]; }
void fasty_pin_update(const char *identifier, const char *json) {
    NSDictionary *result = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
    if (result) [FastyPins[[NSString stringWithUTF8String:identifier]] updateResult:result];
}
