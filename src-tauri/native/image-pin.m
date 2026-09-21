// @author ixxxxoooo
// 原生图片面板：后台解码，主线程创建和展示；系统颜色随主题自动适配。
#import "image-pin.h"
#import <ImageIO/ImageIO.h>
#import <QuartzCore/QuartzCore.h>
NSMutableDictionary<NSString *, FastyPinController *> *FastyPins;
// 文件末尾定义的读图工具（控制器重载画面时复用）
void *fasty_pin_load(const char *path);
void fasty_pin_release(void *image);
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

// 圆形磨砂按钮：按背景亮度自适应（亮背景→深色磨砂+白图标，暗背景→浅色磨砂+深图标）。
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
    const CGFloat buttonSize = 24, gap = 5, margin = 8;
    NSUInteger count = self.toolbar.arrangedSubviews.count;
    CGFloat toolbarWidth = count ? count * buttonSize + (count - 1) * gap : 0;
    self.toolbar.frame = NSMakeRect(MAX(0, imageWidth - toolbarWidth - margin), MAX(0, size.height - buttonSize - margin), toolbarWidth, buttonSize);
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
    CGFloat luminance = [self luminanceBehindToolbar];
    for (FastyPinButton *button in self.toolbar.arrangedSubviews) [button applyBackgroundLuminance:luminance];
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
    if ([action isEqualToString:@"dismiss"]) { [self setOcrPanelOpen:NO]; return; }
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

/// 临时隐没 / 复现：原地编辑期间遮罩要独占那块画面，钉图先让位。
- (void)setVisible:(BOOL)visible {
    if (!self.window) {
        return;
    }
    if (visible) {
        [self.window orderFrontRegardless];
    } else {
        [self.window orderOut:nil];
    }
}

/// 原地标注后按新文件重新载入画面：清掉过期 OCR 结果，按新图比例贴合窗口尺寸。
- (BOOL)reloadImageFromPath:(NSString *)path {
    CGImageRef image = (CGImageRef)fasty_pin_load(path.UTF8String);
    if (!image) { return NO; }
    NSSize pixels = NSMakeSize(CGImageGetWidth(image), CGImageGetHeight(image));
    NSImage *nsImage = [[NSImage alloc] initWithCGImage:image size:pixels];
    CGImageRelease(image);
    self.imageView.image = nsImage;
    self.blocks = @[]; [self.selected removeAllIndexes];
    [self setOcrPanelOpen:NO];
    NSRect frame = self.window.frame;
    CGFloat width = MAX(64.0, frame.size.width);
    CGFloat height = MAX(64.0, round(width * pixels.height / MAX(1.0, pixels.width)));
    NSRect next = NSMakeRect(frame.origin.x, NSMaxY(frame) - height, width, height);
    [self.window setFrame:next display:YES];
    self.baseWidth = width;
    self.imageAspectSize = NSMakeSize(width, height);
    self.window.contentAspectRatio = self.imageAspectSize;
    self.window.contentMinSize = NSMakeSize(64, 64 * height / MAX(1.0, width));
    [self layoutOverlays];
    self.imageView.needsDisplay = YES;
    return YES;
}
@end

// 圆形磨砂按钮：按背景亮度自适应（亮背景→深色磨砂+白图标，暗背景→浅色磨砂+深图标）。
@implementation FastyPinButton {
    NSVisualEffectView *_frost;
    NSView *_tint;
    NSImageView *_icon;
    NSTrackingArea *_hoverTracking;
    BOOL _hovering;
    BOOL _lightBackground;
}
- (instancetype)initWithSymbol:(NSString *)symbol description:(NSString *)description {
    self = [super initWithFrame:NSMakeRect(0, 0, 24, 24)];
    if (self) {
        self.bordered = NO;
        self.bezelStyle = NSBezelStyleShadowlessSquare;
        self.imagePosition = NSImageOnly;
        self.title = @"";
        self.wantsLayer = YES;
        self.layer.masksToBounds = NO;
        _frost = [[NSVisualEffectView alloc] initWithFrame:self.bounds];
        _frost.blendingMode = NSVisualEffectBlendingModeWithinWindow;
        _frost.state = NSVisualEffectStateActive;
        _frost.wantsLayer = YES;
        _frost.layer.masksToBounds = YES;
        _frost.layer.borderWidth = 0.5;
        [self addSubview:_frost];
        _tint = [[NSView alloc] initWithFrame:self.bounds];
        _tint.wantsLayer = YES;
        _tint.layer.masksToBounds = YES;
        [self addSubview:_tint];
        NSImage *image;
        if (@available(macOS 11.0, *)) {
            image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:description];
            image = [image imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:12 weight:NSFontWeightSemibold]];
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
// 亮背景用深色磨砂 + 白图标；暗背景用浅色磨砂 + 深图标，保证两种背景下都高辨识。
- (void)applyBackgroundLuminance:(CGFloat)luminance {
    _lightBackground = luminance > 0.6;
    _frost.material = _lightBackground ? NSVisualEffectMaterialHUDWindow : NSVisualEffectMaterialPopover;
    _icon.contentTintColor = _lightBackground ? NSColor.whiteColor : [NSColor colorWithWhite:0.12 alpha:1.0];
    _tint.layer.backgroundColor = (_lightBackground ? [NSColor colorWithWhite:0.0 alpha:0.5] : [NSColor colorWithWhite:1.0 alpha:0.72]).CGColor;
    [self updateAppearance];
}
// 忽略子视图命中，保证点击落在按钮本身触发 action。
- (NSView *)hitTest:(NSPoint)point {
    NSPoint local = [self convertPoint:point fromView:self.superview];
    return NSPointInRect(local, self.bounds) ? self : nil;
}
- (void)layout {
    [super layout];
    // 始终取居中正方形，保证任何尺寸下都是正圆而非椭圆。
    CGFloat side = MIN(NSWidth(self.bounds), NSHeight(self.bounds));
    NSRect square = NSMakeRect(NSMidX(self.bounds) - side / 2.0, NSMidY(self.bounds) - side / 2.0, side, side);
    _frost.frame = square;
    _tint.frame = square;
    _icon.frame = square;
    CGFloat radius = side / 2.0;
    self.layer.cornerRadius = radius;
    _frost.layer.cornerRadius = radius;
    _tint.layer.cornerRadius = radius;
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
    NSColor *ring = _lightBackground ? [NSColor colorWithWhite:1.0 alpha:(active ? 0.6 : 0.3)] : [NSColor colorWithWhite:0.0 alpha:(active ? 0.32 : 0.14)];
    [CATransaction begin];
    [CATransaction setAnimationDuration:0.12];
    self.layer.transform = active ? CATransform3DMakeScale(1.14, 1.14, 1) : CATransform3DIdentity;
    _frost.layer.borderColor = ring.CGColor;
    [CATransaction commit];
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
            // 始终置顶：高于 App 内 alwaysOnTop / 浮动窗（NSFloatingWindowLevel=3），避免被截图工具页盖住
            panel.level = NSStatusWindowLevel;
            panel.hidesOnDeactivate = NO;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorStationary;
            panel.contentAspectRatio = frame.size; panel.contentMinSize = NSMakeSize(64, 64 * frame.size.height / frame.size.width);
            owner.imageAspectSize = frame.size;

            NSView *container = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
            container.wantsLayer = YES; container.layer.cornerRadius = 10.0; container.layer.masksToBounds = YES;
            panel.contentView = container; owner.container = container;

            FastyPinImageView *view = [[FastyPinImageView alloc] initWithFrame:container.bounds];
            view.owner = owner; view.image = nsImage; view.imageScaling = NSImageScaleProportionallyUpOrDown;
            view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            [container addSubview:view]; owner.imageView = view;

            owner.toolbar = [NSStackView new]; owner.toolbar.hidden = YES; owner.toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal; owner.toolbar.spacing = 5;
            for (NSArray *item in @[@[@"copy", @"doc.on.doc"], @[@"edit", @"pencil"], @[@"ocr", @"text.viewfinder"], @[@"close", @"xmark"]]) {
                NSButton *button = makeButton(owner, item[0], item[1]); [owner.toolbar addArrangedSubview:button];
                [button.widthAnchor constraintEqualToConstant:24].active = YES;
                [button.heightAnchor constraintEqualToConstant:24].active = YES;
                if ([item[0] isEqualToString:@"ocr"]) owner.ocrButton = button;
                if ([item[0] isEqualToString:@"edit"]) owner.editButton = button;
            }
            [view addSubview:owner.toolbar];

            // 右侧 OCR 面板：磨砂侧栏，点 OCR 时窗口向右加宽出现，不遮挡图片。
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

            owner.textCopyButton = makeButton(owner, @"copyText", @"doc.on.doc"); owner.textCopyButton.translatesAutoresizingMaskIntoConstraints = YES;
            owner.textCopyButton.toolTip = owner.labels[@"copy"];
            [(FastyPinButton *)owner.textCopyButton applyBackgroundLuminance:1.0]; [ocrPanel addSubview:owner.textCopyButton];

            [owner layoutOverlays];
            if (!FastyPins) FastyPins = [NSMutableDictionary new];
            FastyPins[owner.identifier] = owner;
            [panel orderFrontRegardless]; [container displayIfNeeded]; [CATransaction flush];
            // 再抬一次，防止随后激活的 alwaysOnTop 插件窗把它压下去
            panel.level = NSStatusWindowLevel;
            [panel orderFrontRegardless];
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

/// 临时隐没 / 复现钉图（原地编辑期间让位）。成功返回 1。
int fasty_pin_set_visible(const char *identifier, int visible) {
    if (!identifier) return 0;
    FastyPinController *owner = FastyPins[[NSString stringWithUTF8String:identifier]];
    if (!owner.window) return 0;
    [owner setVisible:visible != 0];
    return 1;
}

/// 原地标注完成后按磁盘新图刷新钉图显示。成功返回 1。
int fasty_pin_reload_image(const char *identifier, const char *path) {
    if (!identifier || !path) return 0;
    FastyPinController *owner = FastyPins[[NSString stringWithUTF8String:identifier]];
    if (!owner.window || !owner.imageView) return 0;
    NSString *file = [NSString stringWithUTF8String:path];
    return [owner reloadImageFromPath:file] ? 1 : 0;
}

/// 读取钉图图片区域的屏幕 frame（Cocoa 点坐标）。成功返回 1。
int fasty_pin_content_frame(const char *identifier, double *x, double *y, double *w, double *h) {
    if (!identifier || !x || !y || !w || !h) return 0;
    FastyPinController *owner = FastyPins[[NSString stringWithUTF8String:identifier]];
    if (!owner.window || !owner.imageView) return 0;
    NSRect local = owner.imageView.bounds;
    NSRect inWindow = [owner.imageView convertRect:local toView:nil];
    NSRect screen = [owner.window convertRectToScreen:inWindow];
    if (screen.size.width < 1 || screen.size.height < 1) return 0;
    *x = screen.origin.x; *y = screen.origin.y; *w = screen.size.width; *h = screen.size.height;
    return 1;
}
