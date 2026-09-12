// @author ixxxxoooo
// CleanShot 风格截图 Quick Access：右下角缩略图浮层，空格/点击进编辑。
#import <AppKit/AppKit.h>
#import <ImageIO/ImageIO.h>
#import <QuartzCore/QuartzCore.h>

typedef void (*FastyOverlayCallback)(const char *identifier, const char *action);

@interface FastyOverlayPanel : NSPanel
@end
@implementation FastyOverlayPanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@interface FastyOverlayController : NSWindowController <NSWindowDelegate>
@property NSString *identifier;
@property NSDictionary *labels;
@property FastyOverlayCallback callback;
@property NSImageView *imageView;
@property NSView *badge;
@property NSStackView *toolbar;
@property NSTimer *autoClose;
@property id keyMonitor;
@property id globalKeyMonitor;
@property BOOL actionLocked;
@property BOOL spaceArmed;
@property BOOL silentClose;
@property NSInteger armGeneration;
- (void)fire:(NSString *)action;
- (void)teardownMonitors;
- (void)claimKeyFocus;
- (void)disarmKeyboard;
- (void)armKeyboardAfterDelay;
@end

static NSMutableDictionary<NSString *, FastyOverlayController *> *FastyOverlays;
/// 从旧到新；竖向队列最上面是最新一张
static NSMutableArray<NSString *> *FastyOverlayOrder;
static const NSInteger kFastyOverlayMaxCount = 5;
static const CGFloat kFastyOverlayStackGap = 10;
static const NSTimeInterval kFastyOverlayAutoCloseSec = 12.0;

static void fasty_overlay_relayout(void);
static NSScreen *fasty_overlay_target_screen(void);

@implementation FastyOverlayController
- (void)fire:(NSString *)action {
    if (![action isEqualToString:@"closed"]) {
        if (self.actionLocked) return;
        self.actionLocked = YES;
        self.spaceArmed = NO;
        self.armGeneration += 1;
        [self teardownMonitors];
    }
    if (self.callback && self.identifier) {
        self.callback(self.identifier.UTF8String, action.UTF8String);
    }
}
- (void)buttonAction:(NSButton *)sender {
    [self fire:sender.identifier];
}
- (void)claimKeyFocus {
    if (!self.window.isVisible || self.actionLocked) return;
    [self.window makeKeyAndOrderFront:nil];
    [self.window orderFrontRegardless];
}
- (void)teardownMonitors {
    [self.autoClose invalidate]; self.autoClose = nil;
    if (self.keyMonitor) { [NSEvent removeMonitor:self.keyMonitor]; self.keyMonitor = nil; }
    if (self.globalKeyMonitor) { [NSEvent removeMonitor:self.globalKeyMonitor]; self.globalKeyMonitor = nil; }
}
- (void)disarmKeyboard {
    self.spaceArmed = NO;
    self.armGeneration += 1;
    if (self.globalKeyMonitor) { [NSEvent removeMonitor:self.globalKeyMonitor]; self.globalKeyMonitor = nil; }
}
- (void)armKeyboardAfterDelay {
    __weak FastyOverlayController *weakSelf = self;
    NSInteger armGen = ++self.armGeneration;
    self.spaceArmed = NO;
    if (self.globalKeyMonitor) { [NSEvent removeMonitor:self.globalKeyMonitor]; self.globalKeyMonitor = nil; }
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.45 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        FastyOverlayController *strong = weakSelf;
        if (!strong || strong.actionLocked || strong.silentClose) return;
        if (strong.armGeneration != armGen) return;
        if (!strong.window.isVisible) return;
        // 仅队列最新一张响应空格，避免多浮层同时抢按键
        if (FastyOverlayOrder.lastObject && ![FastyOverlayOrder.lastObject isEqualToString:strong.identifier])
            return;
        strong.spaceArmed = YES;
        strong.globalKeyMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^(NSEvent *event) {
            FastyOverlayController *s = weakSelf;
            if (!s || !s.window.isVisible || s.actionLocked || !s.spaceArmed) return;
            if (event.keyCode == 49) {
                dispatch_async(dispatch_get_main_queue(), ^{ [s fire:@"edit"]; });
                return;
            }
            if (event.keyCode == 53) {
                dispatch_async(dispatch_get_main_queue(), ^{ [s fire:@"close"]; });
                return;
            }
            NSEventModifierFlags mods = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl | NSEventModifierFlagOption);
            if (mods == 0) s.spaceArmed = NO;
        }];
        [strong claimKeyFocus];
    });
}
- (void)close {
    [self teardownMonitors];
    [super close];
}
- (void)windowWillClose:(NSNotification *)notification {
    (void)notification;
    self.armGeneration += 1;
    self.spaceArmed = NO;
    [self teardownMonitors];
    NSString *identifier = self.identifier;
    if (identifier) {
        [FastyOverlays removeObjectForKey:identifier];
        [FastyOverlayOrder removeObject:identifier];
    }
    if (!self.silentClose)
        [self fire:@"closed"];
    fasty_overlay_relayout();
    // 关闭后把空格武装交给新的最新一张
    FastyOverlayController *newest = FastyOverlayOrder.lastObject ? FastyOverlays[FastyOverlayOrder.lastObject] : nil;
    [newest armKeyboardAfterDelay];
}
@end

/**
 * 统一圆形按钮：三枚同尺寸、同圆角、同底色，图标居中，避免 SF Symbol 外形不一致显得乱。
 */
@interface FastyOverlayButton : NSButton
@property BOOL hovered;
- (void)applyChrome;
@end
@implementation FastyOverlayButton
- (instancetype)initWithFrame:(NSRect)frameRect {
    self = [super initWithFrame:frameRect];
    if (self) {
        self.bordered = NO;
        self.wantsLayer = YES;
        // 正圆：宽高同为 28 时 radius = 14
        self.layer.cornerRadius = 14;
        self.layer.masksToBounds = YES;
        if (@available(macOS 10.14, *))
            self.layer.cornerCurve = kCACornerCurveContinuous;
        self.layer.borderWidth = 0;
        [self applyChrome];
        NSTrackingArea *area = [[NSTrackingArea alloc] initWithRect:NSZeroRect
            options:NSTrackingInVisibleRect | NSTrackingActiveAlways | NSTrackingMouseEnteredAndExited
            owner:self userInfo:nil];
        [self addTrackingArea:area];
    }
    return self;
}
- (void)applyChrome {
    // 默认就有统一圆形底，悬停只提亮，形状始终一致
    CGFloat alpha = self.hovered ? 0.28 : 0.16;
    self.layer.backgroundColor = [NSColor colorWithWhite:1 alpha:alpha].CGColor;
    self.layer.borderWidth = 0;
}
- (void)mouseEntered:(NSEvent *)event { (void)event; self.hovered = YES; [self applyChrome]; }
- (void)mouseExited:(NSEvent *)event { (void)event; self.hovered = NO; [self applyChrome]; }
@end

static NSButton *makeOverlayButton(FastyOverlayController *owner, NSString *action, NSString *symbol) {
    const CGFloat size = 28;
    FastyOverlayButton *button = [[FastyOverlayButton alloc] initWithFrame:NSMakeRect(0, 0, size, size)];
    button.identifier = action;
    button.target = owner;
    button.action = @selector(buttonAction:);
    button.toolTip = owner.labels[action] ?: action;
    button.imagePosition = NSImageOnly;
    button.imageScaling = NSImageScaleProportionallyDown;
    if (@available(macOS 11.0, *)) {
        NSImage *image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:action];
        // 统一字号/字重，保证三枚视觉重量接近
        NSImageSymbolConfiguration *cfg = [NSImageSymbolConfiguration configurationWithPointSize:12 weight:NSFontWeightMedium scale:NSImageSymbolScaleMedium];
        image = [image imageWithSymbolConfiguration:cfg];
        // 固定绘制盒，避免不同 symbol 固有尺寸把按钮撑得看起来不一样
        image.size = NSMakeSize(14, 14);
        button.image = image;
        button.contentTintColor = [NSColor colorWithWhite:1 alpha:0.95];
    } else {
        button.title = action;
    }
    button.translatesAutoresizingMaskIntoConstraints = NO;
    [button.widthAnchor constraintEqualToConstant:size].active = YES;
    [button.heightAnchor constraintEqualToConstant:size].active = YES;
    return button;
}

static NSView *makeCopiedBadge(NSString *title) {
    NSView *pill = [[NSView alloc] initWithFrame:NSZeroRect];
    pill.wantsLayer = YES;
    pill.layer.cornerRadius = 8;
    pill.layer.masksToBounds = YES;
    if (@available(macOS 10.14, *))
        pill.layer.cornerCurve = kCACornerCurveContinuous;
    pill.layer.backgroundColor = [NSColor colorWithCalibratedRed:0.20 green:0.78 blue:0.45 alpha:0.95].CGColor;
    pill.layer.borderWidth = 0;
    pill.translatesAutoresizingMaskIntoConstraints = NO;

    NSTextField *label = [NSTextField labelWithString:title ?: @"Copied"];
    label.font = [NSFont systemFontOfSize:11 weight:NSFontWeightMedium];
    label.textColor = NSColor.whiteColor;
    label.translatesAutoresizingMaskIntoConstraints = NO;
    [pill addSubview:label];

    [NSLayoutConstraint activateConstraints:@[
        [label.leadingAnchor constraintEqualToAnchor:pill.leadingAnchor constant:9],
        [label.trailingAnchor constraintEqualToAnchor:pill.trailingAnchor constant:-9],
        [label.topAnchor constraintEqualToAnchor:pill.topAnchor constant:3],
        [label.bottomAnchor constraintEqualToAnchor:pill.bottomAnchor constant:-3],
        [pill.heightAnchor constraintEqualToConstant:22],
    ]];
    return pill;
}

static NSScreen *fasty_overlay_target_screen(void) {
    NSScreen *screen = NSScreen.mainScreen;
    for (NSScreen *candidate in NSScreen.screens) {
        if (NSPointInRect(NSEvent.mouseLocation, candidate.frame)) { screen = candidate; break; }
    }
    return screen ?: NSScreen.mainScreen;
}

static NSRect overlayFrameForImage(NSSize pixels) {
    NSScreen *screen = fasty_overlay_target_screen();
    NSRect visible = screen.visibleFrame;
    CGFloat scale = screen.backingScaleFactor ?: 1;
    CGFloat maxW = 280;
    CGFloat maxH = 200;
    CGFloat width = pixels.width / scale;
    CGFloat height = pixels.height / scale;
    CGFloat fit = MIN(1.0, MIN(maxW / MAX(width, 1), maxH / MAX(height, 1)));
    width = MAX(132, width * fit);
    height = MAX(88, height * fit);
    CGFloat margin = 20;
    // 初始位置先贴底；真正入队后再 relayout 竖排
    return NSMakeRect(NSMaxX(visible) - width - margin, NSMinY(visible) + margin, width, height);
}

/// CleanShot 竖向队列：最新在最上面，旧的在下（贴底）；关闭后重排
static void fasty_overlay_relayout(void) {
    if (!FastyOverlayOrder.count) return;
    NSScreen *screen = fasty_overlay_target_screen();
    NSRect visible = screen.visibleFrame;
    CGFloat margin = 20;
    CGFloat y = NSMinY(visible) + margin;
    // 从旧到新：最旧贴底，最新叠在最上面
    for (NSUInteger i = 0; i < FastyOverlayOrder.count; i++) {
        FastyOverlayController *owner = FastyOverlays[FastyOverlayOrder[i]];
        if (!owner.window) continue;
        NSRect frame = owner.window.frame;
        frame.origin.x = NSMaxX(visible) - frame.size.width - margin;
        frame.origin.y = y;
        [owner.window setFrame:frame display:YES animate:YES];
        y += frame.size.height + kFastyOverlayStackGap;
    }
}

int fasty_overlay_show(const char *json, void *rawImage, FastyOverlayCallback callback) {
    NSCAssert(NSThread.isMainThread, @"Overlay requires main thread");
    @autoreleasepool {
        CGImageRef image = (CGImageRef)rawImage;
        if (!image || !json) return 1;
        @try {
            NSDictionary *options = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
            if (![options isKindOfClass:NSDictionary.class]) { CGImageRelease(image); return 1; }
            NSSize pixels = NSMakeSize(CGImageGetWidth(image), CGImageGetHeight(image));
            NSImage *nsImage = [[NSImage alloc] initWithCGImage:image size:pixels];
            CGImageRelease(image); image = NULL;

            if (!FastyOverlays) FastyOverlays = [NSMutableDictionary new];
            if (!FastyOverlayOrder) FastyOverlayOrder = [NSMutableArray new];

            // 超过上限：关掉最旧的（队列顶部），给新图腾位置；走 closed 回调清理 Rust 状态
            while ((NSInteger)FastyOverlayOrder.count >= kFastyOverlayMaxCount) {
                NSString *oldest = FastyOverlayOrder.firstObject;
                FastyOverlayController *old = FastyOverlays[oldest];
                if (!old) { [FastyOverlayOrder removeObjectAtIndex:0]; continue; }
                old.actionLocked = YES;
                [old teardownMonitors];
                [old.window close];
            }

            // 旧浮层不再响应空格（仅最新一张）
            for (NSString *oid in FastyOverlayOrder) {
                [FastyOverlays[oid] disarmKeyboard];
            }

            FastyOverlayController *owner = [FastyOverlayController new];
            owner.identifier = options[@"id"];
            owner.labels = options[@"labels"] ?: @{};
            owner.callback = callback;

            NSRect frame = overlayFrameForImage(pixels);
            FastyOverlayPanel *panel = [[FastyOverlayPanel alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel backing:NSBackingStoreBuffered defer:NO];
            owner.window = panel;
            panel.delegate = owner;
            panel.opaque = NO;
            panel.backgroundColor = NSColor.clearColor;
            panel.hasShadow = NO;
            panel.level = NSStatusWindowLevel;
            panel.hidesOnDeactivate = NO;
            panel.becomesKeyOnlyIfNeeded = NO;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorStationary;
            panel.releasedWhenClosed = NO;

            const CGFloat radius = 12;

            NSView *shell = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, frame.size.height)];
            shell.wantsLayer = YES;
            shell.layer.masksToBounds = NO;
            shell.layer.shadowColor = [NSColor colorWithWhite:0 alpha:1].CGColor;
            shell.layer.shadowOpacity = 0.36;
            shell.layer.shadowRadius = 18;
            shell.layer.shadowOffset = CGSizeMake(0, -4);
            CGPathRef shadowPath = CGPathCreateWithRoundedRect(shell.bounds, radius, radius, NULL);
            shell.layer.shadowPath = shadowPath;
            CGPathRelease(shadowPath);
            panel.contentView = shell;

            NSView *card = [[NSView alloc] initWithFrame:shell.bounds];
            card.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            card.wantsLayer = YES;
            card.layer.cornerRadius = radius;
            card.layer.masksToBounds = YES;
            if (@available(macOS 10.14, *))
                card.layer.cornerCurve = kCACornerCurveContinuous;
            card.layer.backgroundColor = [NSColor colorWithWhite:0.12 alpha:1].CGColor;
            card.layer.borderWidth = 0;
            [shell addSubview:card];

            NSImageView *view = [[NSImageView alloc] initWithFrame:card.bounds];
            view.image = nsImage;
            view.imageScaling = NSImageScaleProportionallyUpOrDown;
            view.imageAlignment = NSImageAlignCenter;
            view.wantsLayer = YES;
            view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            [card addSubview:view];
            owner.imageView = view;

            CAGradientLayer *fade = [CAGradientLayer layer];
            fade.frame = CGRectMake(0, 0, frame.size.width, 52);
            fade.colors = @[
                (__bridge id)[NSColor colorWithWhite:0 alpha:0.0].CGColor,
                (__bridge id)[NSColor colorWithWhite:0 alpha:0.42].CGColor,
            ];
            fade.locations = @[@0.0, @1.0];
            fade.startPoint = CGPointMake(0.5, 1.0);
            fade.endPoint = CGPointMake(0.5, 0.0);
            NSView *fadeView = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, frame.size.width, 52)];
            fadeView.wantsLayer = YES;
            [fadeView setLayer:fade];
            fadeView.autoresizingMask = NSViewWidthSizable | NSViewMaxYMargin;
            [card addSubview:fadeView];

            NSView *badge = makeCopiedBadge(owner.labels[@"copied"] ?: @"Copied");
            [card addSubview:badge];
            owner.badge = badge;
            [NSLayoutConstraint activateConstraints:@[
                [badge.leadingAnchor constraintEqualToAnchor:card.leadingAnchor constant:10],
                [badge.topAnchor constraintEqualToAnchor:card.topAnchor constant:10],
            ]];

            owner.toolbar = [NSStackView new];
            owner.toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal;
            owner.toolbar.spacing = 6;
            owner.toolbar.translatesAutoresizingMaskIntoConstraints = NO;
            for (NSArray *item in @[
                @[@"edit", @"pencil"],
                @[@"pin", @"pin"],
                @[@"close", @"xmark"],
            ]) {
                [owner.toolbar addArrangedSubview:makeOverlayButton(owner, item[0], item[1])];
            }
            [card addSubview:owner.toolbar];
            [NSLayoutConstraint activateConstraints:@[
                [owner.toolbar.trailingAnchor constraintEqualToAnchor:card.trailingAnchor constant:-8],
                [owner.toolbar.bottomAnchor constraintEqualToAnchor:card.bottomAnchor constant:-8],
            ]];

            NSButton *hit = [NSButton buttonWithTitle:@"" target:owner action:@selector(buttonAction:)];
            hit.identifier = @"edit";
            hit.bordered = NO;
            hit.frame = view.frame;
            hit.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            hit.transparent = YES;
            [card addSubview:hit];
            [card addSubview:fadeView];
            [card addSubview:owner.toolbar];
            [card addSubview:badge];

            __weak FastyOverlayController *weakOwner = owner;
            owner.spaceArmed = NO;
            owner.keyMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
                FastyOverlayController *strong = weakOwner;
                if (!strong || !strong.window.isVisible || !strong.spaceArmed) return event;
                if (event.keyCode == 49) { [strong fire:@"edit"]; return nil; }
                if (event.keyCode == 53) { [strong fire:@"close"]; return nil; }
                NSEventModifierFlags mods = event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl | NSEventModifierFlagOption);
                if (mods == 0) strong.spaceArmed = NO;
                return event;
            }];

            // 每张各自倒计时；先截的先到期消失（通常在队列偏上）
            owner.autoClose = [NSTimer scheduledTimerWithTimeInterval:kFastyOverlayAutoCloseSec repeats:NO block:^(__unused NSTimer *timer) {
                [weakOwner fire:@"close"];
            }];

            NSString *key = owner.identifier.length ? owner.identifier : [[NSUUID UUID] UUIDString];
            owner.identifier = key;
            FastyOverlays[key] = owner;
            [FastyOverlayOrder addObject:key];

            [panel orderFrontRegardless];
            fasty_overlay_relayout();
            [owner armKeyboardAfterDelay];
            return 0;
        } @catch (NSException *exception) {
            if (image) CGImageRelease(image);
            NSLog(@"Overlay creation failed: %@", exception.name);
            return 1;
        }
    }
}

void fasty_overlay_close(const char *identifier) {
    if (!identifier) return;
    NSCAssert(NSThread.isMainThread, @"Overlay close requires main thread");
    NSString *key = [NSString stringWithUTF8String:identifier];
    FastyOverlayController *owner = FastyOverlays[key];
    if (!owner) return;
    owner.silentClose = NO;
    [owner.window close];
}

void fasty_overlay_close_all(void) {
    NSCAssert(NSThread.isMainThread, @"Overlay close-all requires main thread");
    if (!FastyOverlays.count) return;
    NSArray<FastyOverlayController *> *all = FastyOverlays.allValues.copy;
    for (FastyOverlayController *owner in all) {
        owner.silentClose = YES;
        owner.actionLocked = YES;
        owner.spaceArmed = NO;
        owner.armGeneration += 1;
        [owner teardownMonitors];
        [owner.window close];
    }
    [FastyOverlays removeAllObjects];
    [FastyOverlayOrder removeAllObjects];
}

void *fasty_overlay_load(const char *path) {
    @autoreleasepool {
        NSURL *url = [NSURL fileURLWithPath:[NSString stringWithUTF8String:path]];
        CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
        if (!source) return NULL;
        CGImageRef image = CGImageSourceCreateImageAtIndex(source, 0, (__bridge CFDictionaryRef)@{(__bridge NSString *)kCGImageSourceShouldCacheImmediately: @YES});
        CFRelease(source);
        return (void *)image;
    }
}

void fasty_overlay_release(void *image) {
    if (image) CGImageRelease((CGImageRef)image);
}
