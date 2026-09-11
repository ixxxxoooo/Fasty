// @author ixxxxoooo
// 原生图片面板：后台解码，主线程创建和展示；工具栏对齐截图标注栏（方角、加高）。
#import "image-pin.h"
#import <ImageIO/ImageIO.h>
#import <QuartzCore/QuartzCore.h>
NSMutableDictionary<NSString *, FastyPinController *> *FastyPins;

// 钉图工具栏尺寸（与截图标注栏一致）
static const CGFloat kPinBtn = 32.0;
static const CGFloat kPinBarH = 40.0;
static const CGFloat kPinPad = 6.0;
static const CGFloat kPinGap = 2.0;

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

// 方角按钮：与截图标注工具栏一致（无圆角磨砂球）
@interface FastyPinButton : NSButton
- (void)applyBackgroundLuminance:(CGFloat)luminance;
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
    CGFloat imageWidth = self.panelOpen ? MAX(64, size.width - self.panelWidth) : size.width;
    CGFloat panelW = self.panelOpen ? size.width - imageWidth : 0;
    self.imageView.frame = NSMakeRect(0, 0, imageWidth, size.height);
    if (self.panelOpen) self.ocrPanel.frame = NSMakeRect(imageWidth, 0, panelW, size.height);
    // 工具栏贴在图片下边缘居中（方角条）
    NSUInteger count = self.toolbar.arrangedSubviews.count;
    CGFloat innerW = count * kPinBtn + (count > 0 ? (count - 1) * kPinGap : 0);
    CGFloat toolbarWidth = innerW + kPinPad * 2;
    CGFloat toolbarHeight = kPinBarH;
    self.toolbar.frame = NSMakeRect(MAX(0, (imageWidth - toolbarWidth) / 2.0),
                                    kPinPad,
                                    toolbarWidth,
                                    toolbarHeight);
    if (self.panelOpen) {
        const CGFloat headerH = 30;
        self.panelTitle.frame = NSMakeRect(12, size.height - headerH + 7, MAX(0, panelW - 76), 16);
        self.dismissTextButton.frame = NSMakeRect(MAX(0, panelW - 30), size.height - headerH + 4, 22, 22);
        self.textCopyButton.frame = NSMakeRect(MAX(0, panelW - 58), size.height - headerH + 4, 22, 22);
        CGFloat textH = MAX(0, size.height - headerH);
        self.textScroll.frame = NSMakeRect(0, 0, panelW, textH);
        self.textView.minSize = NSMakeSize(panelW, textH);
        self.textView.frame = NSMakeRect(0, 0, panelW, MAX(textH, self.textView.frame.size.height));
    }
    [self refreshToolbarAppearance];
}
// 打开/关闭右侧 OCR 面板：窗口向右加宽，图片保持原尺寸不被遮挡。
- (void)setOcrPanelOpen:(BOOL)open {
    if (self.panelOpen == open) return;
    self.panelOpen = open;
    self.ocrPanel.hidden = !open;
    NSWindow *window = self.window;
    NSRect frame = window.frame;
    if (open) {
        self.panelWidth = 280;
        window.contentAspectRatio = NSZeroSize;
        NSRect next = frame;
        next.size.width = frame.size.width + self.panelWidth;
        NSScreen *screen = window.screen;
        if (screen && NSMaxX(next) > NSMaxX(screen.visibleFrame))
            next.origin.x = MAX(NSMinX(screen.visibleFrame), NSMaxX(screen.visibleFrame) - next.size.width);
        window.contentMinSize = NSMakeSize(64 + self.panelWidth, 64);
        [window setFrame:next display:YES];
    } else {
        NSRect next = frame;
        next.size.width = MAX(64, frame.size.width - self.panelWidth);
        [window setFrame:next display:YES];
        window.contentAspectRatio = self.imageAspectSize;
        window.contentMinSize = NSMakeSize(64, 64 * self.imageAspectSize.height / MAX(1, self.imageAspectSize.width));
    }
    [self layoutOverlays];
}
// 采样工具栏区域背后的图片亮度，驱动按钮自适应配色。
- (CGFloat)luminanceBehindToolbar {
    NSImage *image = self.imageView.image;
    NSSize viewSize = self.imageView.bounds.size;
    if (!image || viewSize.width < 1 || viewSize.height < 1) return 0.0;
    CGImageRef full = [image CGImageForProposedRect:NULL context:nil hints:nil];
    if (!full) return 0.0;
    NSSize pixels = NSMakeSize(CGImageGetWidth(full), CGImageGetHeight(full));
    NSRect frame = self.toolbar.frame;
    CGFloat sx = pixels.width / viewSize.width, sy = pixels.height / viewSize.height;
    CGRect region = CGRectMake(frame.origin.x * sx, (viewSize.height - NSMaxY(frame)) * sy, MAX(1, frame.size.width * sx), MAX(1, frame.size.height * sy));
    region = CGRectIntersection(region, CGRectMake(0, 0, pixels.width, pixels.height));
    if (CGRectIsEmpty(region)) return 0.0;
    CGImageRef cropped = CGImageCreateWithImageInRect(full, region);
    if (!cropped) return 0.0;
    uint8_t pixel[4] = {0, 0, 0, 0};
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(pixel, 1, 1, 8, 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx) { CGImageRelease(cropped); return 0.0; }
    CGContextSetInterpolationQuality(ctx, kCGInterpolationMedium);
    CGContextDrawImage(ctx, CGRectMake(0, 0, 1, 1), cropped);
    CGImageRelease(cropped); CGContextRelease(ctx);
    return 0.2126 * pixel[0] / 255.0 + 0.7152 * pixel[1] / 255.0 + 0.0722 * pixel[2] / 255.0;
}
- (void)refreshToolbarAppearance {
    // 白底圆角条固定样式（与标注栏一致）
    if (self.toolbar.wantsLayer) {
        self.toolbar.layer.backgroundColor = [NSColor colorWithCalibratedWhite:1.0 alpha:0.98].CGColor;
        self.toolbar.layer.cornerRadius = 10;
    }
    for (FastyPinButton *button in self.toolbar.arrangedSubviews) [button applyBackgroundLuminance:1.0];
}
- (NSMenu *)contextMenu {
    NSMenu *menu = [NSMenu new];
    for (NSString *action in @[@"copy", @"edit", @"ocr", @"alwaysTop", @"close"]) {
        NSString *title = self.labels[action] ?: @"";
        if ([action isEqualToString:@"alwaysTop"])
            title = self.alwaysOnTop ? (self.labels[@"unpin"] ?: @"") : (self.labels[@"pin"] ?: @"");
        NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:@selector(menuAction:) keyEquivalent:@""];
        item.representedObject = action; item.target = self; [menu addItem:item];
    }
    return menu;
}
- (void)toggleAlwaysOnTop {
    self.alwaysOnTop = !self.alwaysOnTop;
    self.window.level = self.alwaysOnTop ? NSFloatingWindowLevel : NSNormalWindowLevel;
    [self flashHint:self.alwaysOnTop ? (self.labels[@"pinOn"] ?: @"") : (self.labels[@"pinOff"] ?: @"")];
}
- (void)flashHint:(NSString *)text {
    if (!self.hintLabel) return;
    self.hintLabel.stringValue = text ?: @"";
    [self.hintLabel sizeToFit];
    CGFloat imageWidth = self.imageView.bounds.size.width;
    CGFloat imageHeight = self.imageView.bounds.size.height;
    self.hintLabel.frame = NSMakeRect((imageWidth - self.hintLabel.frame.size.width - 16) / 2.0,
                                      imageHeight - 46,
                                      self.hintLabel.frame.size.width + 16, 22);
    self.hintLabel.hidden = NO;
    [NSObject cancelPreviousPerformRequestsWithTarget:self selector:@selector(hideHint) object:nil];
    [self performSelector:@selector(hideHint) withObject:nil afterDelay:0.9];
}
- (void)hideHint { self.hintLabel.hidden = YES; }
- (void)menuAction:(NSMenuItem *)item {
    NSButton *sender = [NSButton new]; sender.identifier = item.representedObject; [self performAction:sender];
}
- (void)performAction:(NSControl *)sender {
    NSString *action = sender.identifier;
    if ([action isEqualToString:@"close"]) { [self.window close]; return; }
    if ([action isEqualToString:@"dismiss"]) { [self setOcrPanelOpen:NO]; return; }
    if ([action isEqualToString:@"alwaysTop"]) { [self toggleAlwaysOnTop]; return; }
    if ([action isEqualToString:@"copy"]) {
        NSPasteboard *board = NSPasteboard.generalPasteboard;
        [board clearContents]; [board writeObjects:@[self.imageView.image]]; return;
    }
    if ([action isEqualToString:@"copyText"]) {
        [NSPasteboard.generalPasteboard clearContents];
        [NSPasteboard.generalPasteboard setString:self.textView.string ?: @"" forType:NSPasteboardTypeString]; return;
    }
    if ([action isEqualToString:@"ocr"]) {
        if (self.recognizing) return;
        self.recognizing = YES; self.ocrButton.enabled = NO;
        [self setOcrPanelOpen:YES];
        self.blocks = @[]; [self.selected removeAllIndexes];
        self.textView.string = self.labels[@"busy"] ?: @"";
        [self layoutOverlays]; self.imageView.needsDisplay = YES;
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
        self.editing = NO; self.editButton.enabled = YES;
        [self setOcrPanelOpen:YES];
        self.textView.string = self.labels[@"editError"] ?: @"";
    } else {
        self.recognizing = NO; self.ocrButton.enabled = YES;
        [self setOcrPanelOpen:YES];
        NSString *text = result[@"text"];
        self.textView.string = result[@"error"] ? self.labels[@"error"] : (text.length ? text : self.labels[@"empty"]);
        self.blocks = result[@"blocks"] ?: @[];
    }
    [self layoutOverlays]; self.imageView.needsDisplay = YES;
}
@end

// 方角图标按钮（对齐截图标注栏）
@implementation FastyPinButton {
    NSImageView *_icon;
    NSTrackingArea *_hoverTracking;
    BOOL _hovering;
    BOOL _lightBackground;
}
- (instancetype)initWithSymbol:(NSString *)symbol description:(NSString *)description {
    self = [super initWithFrame:NSMakeRect(0, 0, kPinBtn, kPinBtn)];
    if (self) {
        self.bordered = NO;
        self.bezelStyle = NSBezelStyleShadowlessSquare;
        self.imagePosition = NSImageOnly;
        self.title = @"";
        self.wantsLayer = YES;
        self.layer.cornerRadius = 0;
        self.layer.masksToBounds = YES;
        NSImage *image = nil;
        if (@available(macOS 11.0, *)) {
            image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:description];
            if (!image && [symbol isEqualToString:@"doc.on.clipboard"])
                image = [NSImage imageWithSystemSymbolName:@"doc.on.doc" accessibilityDescription:description];
            NSImageSymbolConfiguration *cfg =
                [NSImageSymbolConfiguration configurationWithPointSize:14 weight:NSFontWeightMedium scale:NSImageSymbolScaleMedium];
            image = [image imageWithSymbolConfiguration:cfg] ?: image;
            image.template = YES;
        } else {
            image = [NSImage imageNamed:NSImageNameActionTemplate];
        }
        _icon = [[NSImageView alloc] initWithFrame:self.bounds];
        _icon.image = image;
        _icon.imageScaling = NSImageScaleProportionallyDown;
        [self addSubview:_icon];
        [self applyBackgroundLuminance:0.0];
    }
    return self;
}
- (void)applyBackgroundLuminance:(CGFloat)luminance {
    _lightBackground = luminance > 0.55;
    // 白底条用深色图标；OCR 侧栏等深色场景用白图标
    _icon.contentTintColor = _lightBackground
        ? [NSColor colorWithCalibratedWhite:0.22 alpha:1.0]
        : NSColor.whiteColor;
    [self updateAppearance];
}
- (NSView *)hitTest:(NSPoint)point {
    NSPoint local = [self convertPoint:point fromView:self.superview];
    return NSPointInRect(local, self.bounds) ? self : nil;
}
- (void)layout {
    [super layout];
    _icon.frame = self.bounds;
    self.layer.cornerRadius = 6;
}
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (_hoverTracking) [self removeTrackingArea:_hoverTracking];
    _hoverTracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil];
    [self addTrackingArea:_hoverTracking];
}
- (void)mouseEntered:(NSEvent *)event { _hovering = YES; [self updateAppearance]; }
- (void)mouseExited:(NSEvent *)event { _hovering = NO; [self updateAppearance]; }
- (void)setHighlighted:(BOOL)highlighted { [super setHighlighted:highlighted]; [self updateAppearance]; }
- (void)updateAppearance {
    BOOL active = _hovering || self.isHighlighted;
    self.layer.backgroundColor = active
        ? [NSColor colorWithCalibratedRed:0.10 green:0.55 blue:0.95 alpha:0.12].CGColor
        : [NSColor clearColor].CGColor;
}
@end

static NSButton *makeButton(FastyPinController *owner, NSString *action, NSString *symbol) {
    FastyPinButton *button = [[FastyPinButton alloc] initWithSymbol:symbol description:owner.labels[action]];
    button.identifier = action; button.toolTip = owner.labels[action];
    button.target = owner; button.action = @selector(performAction:);
    button.translatesAutoresizingMaskIntoConstraints = NO;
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
    if ([anchor isKindOfClass:NSDictionary.class]) {
        BOOL isScreen = [anchor[@"screen"] boolValue];
        CGFloat w = [anchor[@"width"] doubleValue];
        CGFloat h = [anchor[@"height"] doubleValue];
        CGFloat x = [anchor[@"x"] doubleValue];
        CGFloat y = [anchor[@"y"] doubleValue];
        if (w >= 1 && h >= 1) {
            if (isScreen || !source) {
                // 已是 AppKit 屏幕坐标：原地钉住选区
                return NSMakeRect(x, y, w, h);
            }
            // 相对 source 窗口内容区（截图编辑器 WebView 钉图）
            NSRect rect = NSMakeRect(x, source.contentView.bounds.size.height - y - h, w, h);
            return [source convertRectToScreen:rect];
        }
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
            NSRect frame = initialFrame(options, (__bridge NSWindow *)sourceWindow, pixels);
            // 逻辑点尺寸 = 钉图窗口大小，保证 1:1 原位显示
            NSImage *nsImage = [[NSImage alloc] initWithCGImage:image size:frame.size];
            CGImageRelease(image); image = NULL;
            FastyPinController *owner = [FastyPinController new];
            owner.identifier = options[@"id"]; owner.labels = options[@"labels"]; owner.callback = callback;
            owner.blocks = @[]; owner.selected = [NSMutableIndexSet new];
            FastyImagePanel *panel = [[FastyImagePanel alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
            owner.window = panel; owner.baseWidth = frame.size.width; panel.delegate = owner;
            panel.title = owner.labels[@"title"] ?: @""; panel.releasedWhenClosed = NO;
            panel.opaque = NO; panel.backgroundColor = NSColor.clearColor; panel.hasShadow = YES;
            panel.level = NSFloatingWindowLevel; panel.hidesOnDeactivate = NO;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
            panel.contentAspectRatio = frame.size; panel.contentMinSize = NSMakeSize(64, 64 * frame.size.height / frame.size.width);
            owner.imageAspectSize = frame.size;

            NSView *container = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
            container.wantsLayer = YES;
            container.layer.cornerRadius = 10;
            container.layer.masksToBounds = YES;
            panel.contentView = container; owner.container = container;

            FastyPinImageView *view = [[FastyPinImageView alloc] initWithFrame:container.bounds];
            view.owner = owner; view.image = nsImage; view.imageScaling = NSImageScaleAxesIndependently;
            view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            view.pixelSize = pixels;
            [container addSubview:view]; owner.imageView = view;

            NSTextField *hint = [NSTextField labelWithString:@""];
            hint.font = [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightSemibold];
            hint.textColor = NSColor.whiteColor;
            hint.alignment = NSTextAlignmentCenter;
            hint.wantsLayer = YES;
            hint.layer.cornerRadius = 0;
            hint.layer.backgroundColor = [NSColor colorWithWhite:0.0 alpha:0.62].CGColor;
            hint.hidden = YES;
            hint.autoresizingMask = NSViewMinYMargin;
            [container addSubview:hint]; owner.hintLabel = hint;

            owner.alwaysOnTop = YES;
            owner.flipX = NO;
            owner.flipY = NO;

            owner.toolbar = [NSStackView new];
            owner.toolbar.hidden = YES;
            owner.toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal;
            owner.toolbar.spacing = kPinGap;
            owner.toolbar.alignment = NSLayoutAttributeCenterY;
            owner.toolbar.edgeInsets = NSEdgeInsetsMake(4, kPinPad, 4, kPinPad);
            owner.toolbar.wantsLayer = YES;
            owner.toolbar.layer.cornerRadius = 10;
            owner.toolbar.layer.backgroundColor = [NSColor colorWithCalibratedWhite:1.0 alpha:0.98].CGColor;
            owner.toolbar.layer.borderWidth = 1;
            owner.toolbar.layer.borderColor = [NSColor colorWithCalibratedWhite:0.0 alpha:0.10].CGColor;
            for (NSArray *item in @[
                     @[@"copy", @"doc.on.clipboard"],
                     @[@"edit", @"pencil"],
                     @[@"ocr", @"text.viewfinder"],
                     @[@"close", @"xmark"],
                 ]) {
                NSButton *button = makeButton(owner, item[0], item[1]);
                [owner.toolbar addArrangedSubview:button];
                [button.widthAnchor constraintEqualToConstant:kPinBtn].active = YES;
                [button.heightAnchor constraintEqualToConstant:kPinBtn].active = YES;
                if ([item[0] isEqualToString:@"ocr"]) owner.ocrButton = button;
                if ([item[0] isEqualToString:@"edit"]) owner.editButton = button;
            }
            [view addSubview:owner.toolbar];

            NSVisualEffectView *ocrPanel = [[NSVisualEffectView alloc] initWithFrame:NSMakeRect(frame.size.width, 0, 280, frame.size.height)];
            ocrPanel.material = NSVisualEffectMaterialPopover;
            ocrPanel.blendingMode = NSVisualEffectBlendingModeBehindWindow;
            ocrPanel.state = NSVisualEffectStateActive;
            ocrPanel.hidden = YES; [container addSubview:ocrPanel]; owner.ocrPanel = ocrPanel;

            NSTextField *title = [NSTextField labelWithString:owner.labels[@"ocr"] ?: @""];
            title.font = [NSFont systemFontOfSize:12 weight:NSFontWeightSemibold];
            title.textColor = NSColor.secondaryLabelColor;
            title.translatesAutoresizingMaskIntoConstraints = YES;
            [ocrPanel addSubview:title]; owner.panelTitle = title;

            owner.textScroll = [NSScrollView new]; owner.textScroll.hasVerticalScroller = YES; owner.textScroll.drawsBackground = NO;
            owner.textView = [NSTextView new]; owner.textView.editable = NO; owner.textView.selectable = YES;
            owner.textView.font = [NSFont systemFontOfSize:13]; owner.textView.textColor = NSColor.textColor;
            owner.textView.backgroundColor = NSColor.clearColor;
            owner.textView.verticallyResizable = YES; owner.textView.horizontallyResizable = NO;
            owner.textView.autoresizingMask = NSViewWidthSizable; owner.textView.textContainer.widthTracksTextView = YES;
            owner.textScroll.documentView = owner.textView; [ocrPanel addSubview:owner.textScroll];

            owner.dismissTextButton = makeButton(owner, @"dismiss", @"xmark"); owner.dismissTextButton.translatesAutoresizingMaskIntoConstraints = YES;
            [(FastyPinButton *)owner.dismissTextButton applyBackgroundLuminance:1.0]; [ocrPanel addSubview:owner.dismissTextButton];

            owner.textCopyButton = makeButton(owner, @"copyText", @"doc.on.clipboard"); owner.textCopyButton.translatesAutoresizingMaskIntoConstraints = YES;
            owner.textCopyButton.toolTip = owner.labels[@"copy"];
            [(FastyPinButton *)owner.textCopyButton applyBackgroundLuminance:1.0]; [ocrPanel addSubview:owner.textCopyButton];

            [owner layoutOverlays];
            if (!FastyPins) FastyPins = [NSMutableDictionary new];
            FastyPins[owner.identifier] = owner;
            [panel setFrame:frame display:YES];
            [panel orderFrontRegardless]; [container displayIfNeeded]; [CATransaction flush];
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
