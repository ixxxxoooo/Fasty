// @author ixxxxoooo
// CleanShot 风格截图 Quick Access：左下角统一卡片 + 飞入/飞出缩放动画。
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <ImageIO/ImageIO.h>
#import <QuartzCore/QuartzCore.h>

typedef void (*FastyOverlayCallback)(const char *identifier, const char *action);

/// 统一浮层诊断日志（控制台过滤：[FastyOverlay]）
static void FastyOverlayLog(NSString *fmt, ...) NS_FORMAT_FUNCTION(1, 2);
static void FastyOverlayLog(NSString *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    NSString *msg = [[NSString alloc] initWithFormat:fmt arguments:args];
    va_end(args);
    NSLog(@"[FastyOverlay] %@", msg);
}

static BOOL FastyOverlayAxTrusted(void) {
    NSDictionary *opts = @{(__bridge id)kAXTrustedCheckOptionPrompt: @NO};
    return AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)opts);
}

/// 所有历史浮窗统一外框尺寸，避免大小不一显得乱
static const CGFloat kFastyCardW = 220;
static const CGFloat kFastyCardH = 148;
static const CGFloat kFastyCardRadius = 12;
/// 玻璃边框厚度（尽量窄）
static const CGFloat kFastyGlassRing = 2.0;
static const CGFloat kFastyMargin = 20;
static const NSInteger kFastyOverlayMaxCount = 5;
static const CGFloat kFastyOverlayStackGap = 12;
static const NSTimeInterval kFastyOverlayAutoCloseSec = 60.0;
/// 截完即可空格；其它按键会永久解除，不再延迟重武装
static const NSTimeInterval kFastyOverlayArmDelaySec = 0.0;
/// 截完飞入可稍长；进编辑飞出要短，避免拖慢开窗体感
static const NSTimeInterval kFastyFlyInDuration = 0.32;
static const NSTimeInterval kFastyFlyOutDuration = 0.18;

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
@property NSView *imageView;
@property NSView *badge;
@property NSView *hoverScrim;
@property NSButton *editButton;
@property NSButton *pinButton;
@property NSButton *closeButton;
@property NSView *chromeCard;
@property NSTimer *autoClose;
@property id keyMonitor;
@property id globalKeyMonitor;
@property BOOL actionLocked;
@property BOOL spaceArmed;
@property BOOL silentClose;
@property BOOL animating;
@property BOOL chromeHovered;
@property NSInteger armGeneration;
/// 截完飞入起点（选区）；缩回时可能改用编辑器矩形
@property NSRect fromRect;
/// 进编辑飞出终点：居中或原位（随 editor_placement）
@property NSRect editRect;
- (void)fire:(NSString *)action;
- (void)teardownMonitors;
- (void)disarmKeyboard;
- (void)armKeyboardAfterDelay;
- (BOOL)isNewestInQueue;
/// 指针是否在本浮层上（解除武装后 Esc 仍可关卡）
- (BOOL)isPointerInside;
- (void)setChromeHovered:(BOOL)hovered animated:(BOOL)animated;
- (void)startAutoCloseTimer;
- (void)animateFlyInTo:(NSRect)target then:(void (^)(void))done;
- (void)animateFlyOutThen:(void (^)(void))done;
- (void)animateSlideOutLeftThen:(void (^)(void))done;
@end

static NSMutableDictionary<NSString *, FastyOverlayController *> *FastyOverlays;
/// 从旧到新；竖向队列最上面是最新一张
static NSMutableArray<NSString *> *FastyOverlayOrder;

static void fasty_overlay_relayout(BOOL animate);
static NSScreen *fasty_overlay_target_screen(void);
static NSRect fasty_overlay_stack_frame_at(NSUInteger index);
static NSRect fasty_overlay_parse_from_rect(NSDictionary *options, NSRect fallback);

@implementation FastyOverlayController
- (BOOL)isNewestInQueue {
    return FastyOverlayOrder.lastObject && [FastyOverlayOrder.lastObject isEqualToString:self.identifier];
}
- (void)fire:(NSString *)action {
    if ([action isEqualToString:@"closed"]) {
        if (self.callback && self.identifier)
            self.callback(self.identifier.UTF8String, action.UTF8String);
        return;
    }
    // 飞入中允许空格打断进编辑；其它动作仍等动画结束
    if (self.actionLocked || (self.animating && ![action isEqualToString:@"edit"])) {
        FastyOverlayLog(@"fire 忽略 action=%@ id=%@ locked=%d animating=%d",
            action, self.identifier, self.actionLocked, self.animating);
        return;
    }
    self.actionLocked = YES;
    self.spaceArmed = NO;
    self.armGeneration += 1;
    [self teardownMonitors];
    FastyOverlayLog(@"fire action=%@ id=%@ newest=%d queue=%ld",
        action, self.identifier, self.isNewestInQueue, (long)FastyOverlayOrder.count);

    void (^finish)(void) = ^{
        self.silentClose = YES;
        [self.window close];
        if (self.callback && self.identifier)
            self.callback(self.identifier.UTF8String, action.UTF8String);
    };

    // 进编辑：立刻回调开窗，飞出动画并行，避免「先等动画再开编辑器」的拖沓感
    if ([action isEqualToString:@"edit"]) {
        // 打断飞入：从当前帧直接飞向编辑器
        self.animating = NO;
        if (self.callback && self.identifier)
            self.callback(self.identifier.UTF8String, "edit");
        [self animateFlyOutThen:^{
            self.silentClose = YES;
            [self.window close];
        }];
        return;
    }
    // 钉图：轻微缩小淡出；关闭 / 自动消失：向左滑出
    if ([action isEqualToString:@"pin"]) {
        self.animating = YES;
        [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
            ctx.duration = 0.18;
            ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseIn];
            self.window.animator.alphaValue = 0;
            NSRect shrunk = NSInsetRect(self.window.frame, 12, 8);
            [self.window.animator setFrame:shrunk display:YES];
        } completionHandler:^{
            self.animating = NO;
            finish();
        }];
        return;
    }
    if ([action isEqualToString:@"close"]) {
        [self animateSlideOutLeftThen:finish];
        return;
    }
    finish();
}
- (void)buttonAction:(NSButton *)sender {
    FastyOverlayLog(@"按钮点击 action=%@ id=%@", sender.identifier, self.identifier);
    [self fire:sender.identifier];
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
    FastyOverlayLog(@"disarm id=%@", self.identifier);
}
/// 指针是否落在本浮层窗口内
- (BOOL)isPointerInside {
    if (!self.window || !self.window.isVisible) return NO;
    return NSPointInRect(NSEvent.mouseLocation, self.window.frame);
}
/// 默认只显示缩略图；悬停才出灰色毛玻璃 + 控件
- (void)setChromeHovered:(BOOL)hovered animated:(BOOL)animated {
    if (self.silentClose) return;
    // 飞入未完成时不允许展开控件
    if (self.animating && hovered) return;
    if (self.actionLocked && hovered) return;
    if (self.chromeHovered == hovered) {
        if (!hovered) {
            self.hoverScrim.alphaValue = 0;
            self.badge.alphaValue = 0;
            self.editButton.alphaValue = 0;
            self.pinButton.alphaValue = 0;
            self.closeButton.alphaValue = 0;
        }
        return;
    }
    self.chromeHovered = hovered;
    CGFloat alpha = hovered ? 1.0 : 0.0;
    if (!animated) {
        self.hoverScrim.alphaValue = alpha;
        self.badge.alphaValue = alpha;
        self.editButton.alphaValue = alpha;
        self.pinButton.alphaValue = alpha;
        self.closeButton.alphaValue = alpha;
        return;
    }
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
        ctx.duration = hovered ? 0.16 : 0.12;
        ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
        self.hoverScrim.animator.alphaValue = alpha;
        self.badge.animator.alphaValue = alpha;
        self.editButton.animator.alphaValue = alpha;
        self.pinButton.animator.alphaValue = alpha;
        self.closeButton.animator.alphaValue = alpha;
    } completionHandler:nil];
}
- (void)mouseEntered:(NSEvent *)event {
    (void)event;
    [self setChromeHovered:YES animated:YES];
}
- (void)mouseExited:(NSEvent *)event {
    (void)event;
    [self setChromeHovered:NO animated:YES];
}
- (void)startAutoCloseTimer {
    [self.autoClose invalidate];
    __weak FastyOverlayController *weakSelf = self;
    self.autoClose = [NSTimer scheduledTimerWithTimeInterval:kFastyOverlayAutoCloseSec repeats:NO block:^(__unused NSTimer *timer) {
        FastyOverlayLog(@"自动关闭触发 id=%@", weakSelf.identifier);
        [weakSelf fire:@"close"];
    }];
}
- (void)animateFlyInTo:(NSRect)target then:(void (^)(void))done {
    self.animating = YES;
    // 飞入过程保持「纯缩略图」，控件等落地后再按悬停决定
    [self setChromeHovered:NO animated:NO];
    self.hoverScrim.alphaValue = 0;
    self.badge.alphaValue = 0;
    self.editButton.alphaValue = 0;
    self.pinButton.alphaValue = 0;
    self.closeButton.alphaValue = 0;
    FastyOverlayLog(@"fly-in 开始 id=%@ → {%.0f,%.0f %.0fx%.0f}",
        self.identifier, target.origin.x, target.origin.y, target.size.width, target.size.height);
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
        ctx.duration = kFastyFlyInDuration;
        ctx.allowsImplicitAnimation = YES;
        ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
        [self.window.animator setFrame:target display:YES];
    } completionHandler:^{
        // 飞入中已被空格打断进编辑时，勿再武装/开定时器
        if (self.actionLocked || self.silentClose) {
            FastyOverlayLog(@"fly-in 结束忽略（已触发动作）id=%@", self.identifier);
            return;
        }
        self.animating = NO;
        FastyOverlayLog(@"fly-in 结束 id=%@", self.identifier);
        if ([self isPointerInside])
            [self setChromeHovered:YES animated:YES];
        if (done) done();
    }];
}
- (void)animateFlyOutThen:(void (^)(void))done {
    NSRect dest = self.editRect;
    if (NSIsEmptyRect(dest) || dest.size.width < 8 || dest.size.height < 8) {
        dest = self.fromRect;
    }
    if (NSIsEmptyRect(dest) || dest.size.width < 8 || dest.size.height < 8) {
        dest = NSInsetRect(self.window.frame, -48, -36);
    }
    self.animating = YES;
    [self setChromeHovered:NO animated:NO];
    self.hoverScrim.alphaValue = 0;
    self.badge.alphaValue = 0;
    self.editButton.alphaValue = 0;
    self.pinButton.alphaValue = 0;
    self.closeButton.alphaValue = 0;
    FastyOverlayLog(@"fly-out 开始 id=%@ → {%.0f,%.0f %.0fx%.0f}",
        self.identifier, dest.origin.x, dest.origin.y, dest.size.width, dest.size.height);
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
        ctx.duration = kFastyFlyOutDuration;
        ctx.allowsImplicitAnimation = YES;
        ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
        [self.window.animator setFrame:dest display:YES];
        self.window.animator.alphaValue = 0.0;
    } completionHandler:^{
        self.animating = NO;
        FastyOverlayLog(@"fly-out 结束 id=%@", self.identifier);
        if (done) done();
    }];
}
/// 关闭 / 自动消失：向左滑出并淡出
- (void)animateSlideOutLeftThen:(void (^)(void))done {
    self.animating = YES;
    [self setChromeHovered:NO animated:NO];
    self.hoverScrim.alphaValue = 0;
    self.badge.alphaValue = 0;
    self.editButton.alphaValue = 0;
    self.pinButton.alphaValue = 0;
    self.closeButton.alphaValue = 0;
    NSRect frame = self.window.frame;
    NSRect dest = frame;
    // 完全滑出屏幕左侧（再多留一点边距）
    dest.origin.x = NSMinX(frame) - frame.size.width - 36;
    FastyOverlayLog(@"slide-out-left 开始 id=%@ → x=%.0f", self.identifier, dest.origin.x);
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
        ctx.duration = 0.32;
        ctx.allowsImplicitAnimation = YES;
        ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
        [self.window.animator setFrame:dest display:YES];
        self.window.animator.alphaValue = 0.0;
    } completionHandler:^{
        self.animating = NO;
        FastyOverlayLog(@"slide-out-left 结束 id=%@", self.identifier);
        if (done) done();
    }];
}
- (void)armKeyboardAfterDelay {
    __weak FastyOverlayController *weakSelf = self;
    NSInteger armGen = ++self.armGeneration;
    self.spaceArmed = NO;
    if (self.globalKeyMonitor) { [NSEvent removeMonitor:self.globalKeyMonitor]; self.globalKeyMonitor = nil; }
    FastyOverlayLog(@"arm 预约 gen=%ld delay=%.2fs id=%@ axTrusted=%d",
        (long)armGen, kFastyOverlayArmDelaySec, self.identifier, FastyOverlayAxTrusted());

    void (^doArm)(void) = ^{
        FastyOverlayController *strong = weakSelf;
        if (!strong) return;
        // 飞入中也允许武装，空格可立刻打断进编辑
        if (strong.actionLocked || strong.silentClose) {
            FastyOverlayLog(@"arm 取消 gen=%ld id=%@ locked=%d silent=%d",
                (long)armGen, strong.identifier, strong.actionLocked, strong.silentClose);
            return;
        }
        if (strong.armGeneration != armGen) return;
        if (!strong.window.isVisible) return;
        if (![strong isNewestInQueue]) {
            FastyOverlayLog(@"arm 跳过 gen=%ld id=%@（不是最新）", (long)armGen, strong.identifier);
            return;
        }
        strong.spaceArmed = YES;
        BOOL ax = FastyOverlayAxTrusted();
        strong.globalKeyMonitor = [NSEvent addGlobalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^(NSEvent *event) {
            FastyOverlayController *s = weakSelf;
            if (!s || !s.window.isVisible || s.actionLocked) return;
            if (!s.spaceArmed || ![s isNewestInQueue]) return;

            NSEventModifierFlags mods = event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask;
            BOOL hasChord = (mods & (NSEventModifierFlagCommand | NSEventModifierFlagControl
                | NSEventModifierFlagOption | NSEventModifierFlagFunction)) != 0;

            // 空格：武装期内无需悬停即可进编辑；带修饰键视为其它操作
            if (event.keyCode == 49) {
                if (hasChord) {
                    FastyOverlayLog(@"global 修饰空格永久解除 keyCode=49 id=%@", s.identifier);
                    dispatch_async(dispatch_get_main_queue(), ^{ [s disarmKeyboard]; });
                    return;
                }
                FastyOverlayLog(@"global 空格 → edit id=%@", s.identifier);
                dispatch_async(dispatch_get_main_queue(), ^{ [s fire:@"edit"]; });
                return;
            }
            // Esc：武装期内关闭
            if (event.keyCode == 53) {
                FastyOverlayLog(@"global Esc → close id=%@", s.identifier);
                dispatch_async(dispatch_get_main_queue(), ^{ [s fire:@"close"]; });
                return;
            }
            // 其它按键：用户已在打字/操作 → 永久解除空格，避免误开编辑器
            FastyOverlayLog(@"global 其它键永久解除空格 keyCode=%u id=%@", event.keyCode, s.identifier);
            dispatch_async(dispatch_get_main_queue(), ^{ [s disarmKeyboard]; });
        }];
        [strong.window orderFrontRegardless];
        FastyOverlayLog(@"arm 完成 gen=%ld id=%@ axTrusted=%d（空格无需悬停；其它键永久解除）",
            (long)armGen, strong.identifier, ax);
        if (!ax)
            FastyOverlayLog(@"警告：无辅助功能权限时，其它 App 前台按空格可能无效");
    };

    if (kFastyOverlayArmDelaySec <= 0) {
        doArm();
        return;
    }
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kFastyOverlayArmDelaySec * NSEC_PER_SEC)),
        dispatch_get_main_queue(), doArm);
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
    FastyOverlayLog(@"windowWillClose id=%@ silent=%d remain=%ld",
        identifier, self.silentClose, (long)FastyOverlayOrder.count);
    if (!self.silentClose)
        [self fire:@"closed"];
    fasty_overlay_relayout(YES);
    FastyOverlayController *newest = FastyOverlayOrder.lastObject ? FastyOverlays[FastyOverlayOrder.lastObject] : nil;
    if (newest) {
        FastyOverlayLog(@"移交空格武装 → %@", newest.identifier);
        [newest armKeyboardAfterDelay];
    }
}
@end

@interface FastyOverlayButton : NSButton
@property BOOL hovered;
@property CGFloat chromeSize;
- (void)applyChrome;
- (void)syncCircleMask;
@end
@implementation FastyOverlayButton
- (instancetype)initWithFrame:(NSRect)frameRect {
    self = [super initWithFrame:frameRect];
    if (self) {
        self.chromeSize = 28;
        self.bordered = NO;
        self.wantsLayer = YES;
        self.focusRingType = NSFocusRingTypeNone;
        [self setButtonType:NSButtonTypeMomentaryChange];
        // 必须用普通圆角；continuous 在略扁的 bounds 上会显成椭圆
        self.layer.masksToBounds = YES;
        if (@available(macOS 10.14, *))
            self.layer.cornerCurve = kCACornerCurveCircular;
        [self syncCircleMask];
        [self applyChrome];
        NSTrackingArea *area = [[NSTrackingArea alloc] initWithRect:NSZeroRect
            options:NSTrackingInVisibleRect | NSTrackingActiveAlways | NSTrackingMouseEnteredAndExited
            owner:self userInfo:nil];
        [self addTrackingArea:area];
    }
    return self;
}
- (void)syncCircleMask {
    // 始终按最短边做正圆，避免 Auto Layout 把按钮拉扁后变成椭圆
    CGFloat side = MIN(self.bounds.size.width, self.bounds.size.height);
    if (side < 1)
        side = self.chromeSize > 0 ? self.chromeSize : 28;
    self.layer.cornerRadius = side / 2.0;
}
- (void)layout {
    [super layout];
    [self syncCircleMask];
}
- (void)setFrameSize:(NSSize)newSize {
    // 强制正方形，杜绝系统按图标 intrinsic 拉成椭圆
    CGFloat side = self.chromeSize > 0 ? self.chromeSize : MIN(newSize.width, newSize.height);
    [super setFrameSize:NSMakeSize(side, side)];
    [self syncCircleMask];
}
- (NSSize)intrinsicContentSize {
    CGFloat side = self.chromeSize > 0 ? self.chromeSize : 28;
    return NSMakeSize(side, side);
}
- (void)applyChrome {
    // 参考稿：实心浅灰圆 + 深色图标
    CGFloat fill = self.hovered ? 0.97 : 0.90;
    self.layer.backgroundColor = [NSColor colorWithWhite:fill alpha:1.0].CGColor;
    self.layer.borderWidth = 0;
    [self syncCircleMask];
}
- (void)mouseEntered:(NSEvent *)event { (void)event; self.hovered = YES; [self applyChrome]; }
- (void)mouseExited:(NSEvent *)event { (void)event; self.hovered = NO; [self applyChrome]; }
@end

static NSButton *makeOverlayButton(FastyOverlayController *owner, NSString *action, NSString *symbol) {
    const CGFloat size = 28;
    FastyOverlayButton *button = [[FastyOverlayButton alloc] initWithFrame:NSMakeRect(0, 0, size, size)];
    button.chromeSize = size;
    button.identifier = action;
    button.target = owner;
    button.action = @selector(buttonAction:);
    button.toolTip = owner.labels[action] ?: action;
    button.imagePosition = NSImageOnly;
    button.imageScaling = NSImageScaleProportionallyDown;
    if (@available(macOS 11.0, *)) {
        NSImage *image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:action];
        NSImageSymbolConfiguration *cfg = [NSImageSymbolConfiguration configurationWithPointSize:11 weight:NSFontWeightSemibold scale:NSImageSymbolScaleMedium];
        image = [image imageWithSymbolConfiguration:cfg];
        image.size = NSMakeSize(13, 13);
        button.image = image;
        // 浅灰圆形底上用深色图标，保证对比度
        button.contentTintColor = [NSColor colorWithWhite:0.18 alpha:0.92];
    } else {
        button.title = action;
    }
    button.translatesAutoresizingMaskIntoConstraints = NO;
    [button setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [button setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationVertical];
    [button setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [button setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationVertical];
    NSLayoutConstraint *w = [button.widthAnchor constraintEqualToConstant:size];
    NSLayoutConstraint *h = [button.heightAnchor constraintEqualToConstant:size];
    w.priority = NSLayoutPriorityRequired;
    h.priority = NSLayoutPriorityRequired;
    w.active = YES;
    h.active = YES;
    [button.widthAnchor constraintEqualToAnchor:button.heightAnchor].active = YES;
    [button syncCircleMask];
    return button;
}

static NSView *makeCopiedBadge(NSString *title) {
    // 浅灰胶囊 + 深色字，叠在深灰毛玻璃上（对齐参考稿 Copy/Save 质感）
    NSView *pill = [[NSView alloc] initWithFrame:NSZeroRect];
    pill.wantsLayer = YES;
    pill.layer.cornerRadius = 11;
    pill.layer.masksToBounds = YES;
    if (@available(macOS 10.14, *))
        pill.layer.cornerCurve = kCACornerCurveContinuous;
    pill.layer.backgroundColor = [NSColor colorWithWhite:0.92 alpha:1.0].CGColor;
    pill.layer.borderWidth = 0;
    pill.translatesAutoresizingMaskIntoConstraints = NO;

    NSStackView *row = [NSStackView new];
    row.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    row.alignment = NSLayoutAttributeCenterY;
    row.spacing = 4;
    row.translatesAutoresizingMaskIntoConstraints = NO;
    [pill addSubview:row];

    if (@available(macOS 11.0, *)) {
        NSImageView *icon = [[NSImageView alloc] initWithFrame:NSZeroRect];
        NSImage *check = [NSImage imageWithSystemSymbolName:@"checkmark" accessibilityDescription:title];
        NSImageSymbolConfiguration *cfg = [NSImageSymbolConfiguration configurationWithPointSize:9 weight:NSFontWeightBold scale:NSImageSymbolScaleMedium];
        check = [check imageWithSymbolConfiguration:cfg];
        check.size = NSMakeSize(10, 10);
        icon.image = check;
        icon.contentTintColor = [NSColor colorWithWhite:0.15 alpha:0.95];
        icon.translatesAutoresizingMaskIntoConstraints = NO;
        [icon.widthAnchor constraintEqualToConstant:10].active = YES;
        [icon.heightAnchor constraintEqualToConstant:10].active = YES;
        [row addArrangedSubview:icon];
    }

    NSTextField *label = [NSTextField labelWithString:title ?: @"Copied"];
    label.font = [NSFont systemFontOfSize:10 weight:NSFontWeightMedium];
    label.textColor = [NSColor colorWithWhite:0.15 alpha:0.95];
    label.translatesAutoresizingMaskIntoConstraints = NO;
    [row addArrangedSubview:label];

    [NSLayoutConstraint activateConstraints:@[
        [row.leadingAnchor constraintEqualToAnchor:pill.leadingAnchor constant:8],
        [row.trailingAnchor constraintEqualToAnchor:pill.trailingAnchor constant:-8],
        [row.topAnchor constraintEqualToAnchor:pill.topAnchor constant:4],
        [row.bottomAnchor constraintEqualToAnchor:pill.bottomAnchor constant:-4],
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

/// 队列第 index 张（从旧到新）的统一目标 frame
static NSRect fasty_overlay_stack_frame_at(NSUInteger index) {
    NSScreen *screen = fasty_overlay_target_screen();
    NSRect visible = screen.visibleFrame;
    CGFloat y = NSMinY(visible) + kFastyMargin + index * (kFastyCardH + kFastyOverlayStackGap);
    return NSMakeRect(NSMinX(visible) + kFastyMargin, y, kFastyCardW, kFastyCardH);
}

static NSRect fasty_overlay_parse_from_rect(NSDictionary *options, NSRect fallback) {
    NSNumber *x = options[@"fromX"];
    NSNumber *y = options[@"fromY"];
    NSNumber *w = options[@"fromW"];
    NSNumber *h = options[@"fromH"];
    if (![x isKindOfClass:NSNumber.class] || ![y isKindOfClass:NSNumber.class]
        || ![w isKindOfClass:NSNumber.class] || ![h isKindOfClass:NSNumber.class]) {
        return fallback;
    }
    NSRect r = NSMakeRect(x.doubleValue, y.doubleValue, w.doubleValue, h.doubleValue);
    if (r.size.width < 8 || r.size.height < 8) return fallback;
    return r;
}

/// 按 editor_placement 估算编辑器窗口矩形（Cocoa），供飞出/缩回飞入对齐
static NSRect fasty_overlay_edit_rect(NSString *placement, NSRect capture, NSSize imagePoints) {
    NSScreen *screen = fasty_overlay_target_screen();
    NSRect visible = screen.visibleFrame;
    const CGFloat chromeW = 24;
    const CGFloat chromeH = 88;
    BOOL inplace = [placement isEqualToString:@"inplace"] && capture.size.width >= 8 && capture.size.height >= 8;
    CGFloat baseW = inplace ? capture.size.width : MAX(imagePoints.width, 1);
    CGFloat baseH = inplace ? capture.size.height : MAX(imagePoints.height, 1);
    CGFloat minW = MIN(820.0, visible.size.width * 0.88);
    CGFloat minH = MIN(360.0, visible.size.height * 0.88);
    CGFloat maxW = visible.size.width * 0.88;
    CGFloat maxH = visible.size.height * 0.88;
    CGFloat targetW = MIN(MAX(baseW + chromeW, minW), maxW);
    CGFloat targetH = MIN(MAX(baseH + chromeH, minH), maxH);

    if (inplace) {
        // 对齐 editor_frame_over_content：画布居中叠在选区上
        CGFloat bodyH = MAX(targetH - chromeH, 1);
        CGFloat imgOffX = MAX(0, (targetW - capture.size.width) / 2.0);
        CGFloat imgOffY = MAX(0, (bodyH - capture.size.height) / 2.0);
        return NSMakeRect(capture.origin.x - imgOffX, capture.origin.y - imgOffY, targetW, targetH);
    }
    // 屏幕居中
    return NSMakeRect(
        NSMidX(visible) - targetW / 2.0,
        NSMidY(visible) - targetH / 2.0,
        targetW,
        targetH
    );
}

static void fasty_overlay_relayout(BOOL animate) {
    if (!FastyOverlayOrder.count) return;
    for (NSUInteger i = 0; i < FastyOverlayOrder.count; i++) {
        FastyOverlayController *owner = FastyOverlays[FastyOverlayOrder[i]];
        if (!owner.window || owner.animating) continue;
        NSRect frame = fasty_overlay_stack_frame_at(i);
        if (animate) {
            [NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx) {
                ctx.duration = 0.28;
                ctx.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
                [owner.window.animator setFrame:frame display:YES];
            } completionHandler:nil];
        } else {
            [owner.window setFrame:frame display:YES];
        }
    }
    FastyOverlayLog(@"relayout count=%ld animate=%d newest=%@",
        (long)FastyOverlayOrder.count, animate, FastyOverlayOrder.lastObject);
}

int fasty_overlay_show(const char *json, void *rawImage, FastyOverlayCallback callback) {
    NSCAssert(NSThread.isMainThread, @"Overlay requires main thread");
    @autoreleasepool {
        CGImageRef image = (CGImageRef)rawImage;
        CGImageRef cgForLayer = NULL;
        if (!image || !json) return 1;
        @try {
            NSDictionary *options = [NSJSONSerialization JSONObjectWithData:[[NSString stringWithUTF8String:json] dataUsingEncoding:NSUTF8StringEncoding] options:0 error:nil];
            if (![options isKindOfClass:NSDictionary.class]) { CGImageRelease(image); return 1; }
            NSSize pixels = NSMakeSize(CGImageGetWidth(image), CGImageGetHeight(image));
            // 逻辑点尺寸用于动画估算；图层直接挂 CGImage 保证能显示
            NSScreen *screen = fasty_overlay_target_screen();
            CGFloat scale = screen.backingScaleFactor ?: 1;
            NSSize pointSize = NSMakeSize(MAX(pixels.width / scale, 1), MAX(pixels.height / scale, 1));
            cgForLayer = CGImageRetain(image);
            NSImage *nsImage = [[NSImage alloc] initWithCGImage:image size:pointSize];
            CGImageRelease(image); image = NULL;

            if (!FastyOverlays) FastyOverlays = [NSMutableDictionary new];
            if (!FastyOverlayOrder) FastyOverlayOrder = [NSMutableArray new];

            while ((NSInteger)FastyOverlayOrder.count >= kFastyOverlayMaxCount) {
                NSString *oldest = FastyOverlayOrder.firstObject;
                FastyOverlayController *old = FastyOverlays[oldest];
                if (!old) { [FastyOverlayOrder removeObjectAtIndex:0]; continue; }
                FastyOverlayLog(@"超限淘汰最旧 id=%@", oldest);
                old.actionLocked = YES;
                [old teardownMonitors];
                [old.window close];
            }

            for (NSString *oid in FastyOverlayOrder) {
                [FastyOverlays[oid] disarmKeyboard];
            }

            FastyOverlayController *owner = [FastyOverlayController new];
            owner.identifier = options[@"id"];
            owner.labels = options[@"labels"] ?: @{};
            owner.callback = callback;

            NSUInteger stackIndex = FastyOverlayOrder.count; // 即将入队的位置
            NSRect finalFrame = fasty_overlay_stack_frame_at(stackIndex);
            NSRect fallbackFrom = NSInsetRect(finalFrame, -56, -40);
            NSRect captureRect = fasty_overlay_parse_from_rect(options, NSZeroRect);
            NSString *placement = [options[@"placement"] isKindOfClass:NSString.class]
                ? options[@"placement"] : @"center";
            BOOL flyFromEdit = [options[@"flyFromEdit"] boolValue];
            NSRect editRect = fasty_overlay_edit_rect(placement, captureRect, pointSize);
            // 截完：从选区飞入；从编辑器缩回：从居中/原位编辑器矩形飞入
            NSRect fromRect;
            if (flyFromEdit) {
                fromRect = editRect;
            } else if (captureRect.size.width >= 8) {
                fromRect = captureRect;
            } else {
                fromRect = fallbackFrom;
            }
            owner.fromRect = fromRect;
            owner.editRect = editRect;
            FastyOverlayLog(@"动画矩形 placement=%@ flyFromEdit=%d capture=%@ edit={%.0f,%.0f %.0fx%.0f} from={%.0f,%.0f %.0fx%.0f}",
                placement, flyFromEdit,
                captureRect.size.width >= 8 ? @"yes" : @"no",
                editRect.origin.x, editRect.origin.y, editRect.size.width, editRect.size.height,
                fromRect.origin.x, fromRect.origin.y, fromRect.size.width, fromRect.size.height);

            FastyOverlayPanel *panel = [[FastyOverlayPanel alloc] initWithContentRect:fromRect
                styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                backing:NSBackingStoreBuffered defer:NO];
            owner.window = panel;
            panel.delegate = owner;
            panel.opaque = NO;
            panel.backgroundColor = NSColor.clearColor;
            panel.hasShadow = NO; // 用自绘阴影，避免系统阴影发虚
            panel.level = NSStatusWindowLevel;
            panel.hidesOnDeactivate = NO;
            panel.becomesKeyOnlyIfNeeded = NO;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces
                | NSWindowCollectionBehaviorFullScreenAuxiliary
                | NSWindowCollectionBehaviorStationary;
            panel.releasedWhenClosed = NO;
            panel.alphaValue = 1;

            NSView *shell = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, fromRect.size.width, fromRect.size.height)];
            shell.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            shell.wantsLayer = YES;
            shell.layer.masksToBounds = NO;
            // 统一阴影：足够深，方便在浅色桌面上区分
            shell.layer.shadowColor = [NSColor colorWithWhite:0 alpha:1].CGColor;
            shell.layer.shadowOpacity = 0.42;
            shell.layer.shadowRadius = 20;
            shell.layer.shadowOffset = CGSizeMake(0, -5);
            panel.contentView = shell;

            // 窄玻璃边框：外圈 vibrancy，内嵌图片，只露出一圈毛玻璃
            NSVisualEffectView *glass = [[NSVisualEffectView alloc] initWithFrame:shell.bounds];
            glass.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            glass.blendingMode = NSVisualEffectBlendingModeBehindWindow;
            glass.state = NSVisualEffectStateActive;
            glass.material = NSVisualEffectMaterialHUDWindow;
            glass.wantsLayer = YES;
            glass.layer.cornerRadius = kFastyCardRadius;
            glass.layer.masksToBounds = YES;
            if (@available(macOS 10.14, *))
                glass.layer.cornerCurve = kCACornerCurveContinuous;
            // 极细高光描边，增强玻璃轮廓
            glass.layer.borderWidth = 0.5;
            glass.layer.borderColor = [NSColor colorWithWhite:1 alpha:0.40].CGColor;
            [shell addSubview:glass];

            NSRect cardFrame = NSInsetRect(shell.bounds, kFastyGlassRing, kFastyGlassRing);
            NSView *card = [[NSView alloc] initWithFrame:cardFrame];
            card.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            card.wantsLayer = YES;
            card.layer.cornerRadius = MAX(2.0, kFastyCardRadius - kFastyGlassRing);
            card.layer.masksToBounds = YES;
            if (@available(macOS 10.14, *))
                card.layer.cornerCurve = kCACornerCurveContinuous;
            card.layer.backgroundColor = NSColor.clearColor.CGColor;
            card.layer.borderWidth = 0;
            [glass addSubview:card];
            owner.chromeCard = card;

            void (^refreshShadowPath)(void) = ^{
                CGPathRef path = CGPathCreateWithRoundedRect(shell.bounds, kFastyCardRadius, kFastyCardRadius, NULL);
                shell.layer.shadowPath = path;
                CGPathRelease(path);
            };
            refreshShadowPath();

            // 用普通 NSView + layer.contents 做 aspect-fill，避免 NSImageView 把 contents 清掉
            NSView *view = [[NSView alloc] initWithFrame:card.bounds];
            view.wantsLayer = YES;
            view.layer.masksToBounds = YES;
            view.layer.contentsGravity = kCAGravityResizeAspectFill;
            view.layer.contentsScale = scale;
            if (cgForLayer) {
                view.layer.contents = (__bridge id)cgForLayer;
                CGImageRelease(cgForLayer);
                cgForLayer = NULL;
            } else {
                // 极端回退：拉伸铺满
                NSImageView *fallback = [[NSImageView alloc] initWithFrame:view.bounds];
                fallback.image = nsImage;
                fallback.imageScaling = NSImageScaleAxesIndependently;
                fallback.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
                [view addSubview:fallback];
            }
            view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            [card addSubview:view];
            owner.imageView = view;

            // 悬停遮罩：深灰毛玻璃（模糊缩略图 + 炭灰色罩），对齐参考稿，默认隐藏
            NSView *scrimHost = [[NSView alloc] initWithFrame:card.bounds];
            scrimHost.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            scrimHost.wantsLayer = YES;
            scrimHost.layer.masksToBounds = YES;
            scrimHost.layer.cornerRadius = MAX(2.0, kFastyCardRadius - kFastyGlassRing);
            if (@available(macOS 10.14, *))
                scrimHost.layer.cornerCurve = kCACornerCurveContinuous;
            // 细亮边，玻璃轮廓
            scrimHost.layer.borderWidth = 0.5;
            scrimHost.layer.borderColor = [NSColor colorWithWhite:1 alpha:0.22].CGColor;
            scrimHost.alphaValue = 0;

            NSVisualEffectView *blur = [[NSVisualEffectView alloc] initWithFrame:scrimHost.bounds];
            blur.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            blur.blendingMode = NSVisualEffectBlendingModeWithinWindow; // 高斯模糊下方缩略图
            blur.state = NSVisualEffectStateActive;
            blur.material = NSVisualEffectMaterialHUDWindow;
            blur.appearance = [NSAppearance appearanceNamed:NSAppearanceNameVibrantDark];
            [scrimHost addSubview:blur];

            // 再压一层炭灰，做出参考图那种深灰玻璃感
            NSView *tint = [[NSView alloc] initWithFrame:scrimHost.bounds];
            tint.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            tint.wantsLayer = YES;
            tint.layer.backgroundColor = [NSColor colorWithWhite:0.14 alpha:0.55].CGColor;
            [scrimHost addSubview:tint];

            [card addSubview:scrimHost];
            owner.hoverScrim = scrimHost;

            NSView *badge = makeCopiedBadge(owner.labels[@"copied"] ?: @"Copied");
            badge.alphaValue = 0;
            [card addSubview:badge];
            owner.badge = badge;
            [NSLayoutConstraint activateConstraints:@[
                [badge.leadingAnchor constraintEqualToAnchor:card.leadingAnchor constant:10],
                [badge.topAnchor constraintEqualToAnchor:card.topAnchor constant:10],
            ]];

            // 全卡点击进编辑（按钮叠在上面，不挡角落操作）
            NSButton *hit = [NSButton buttonWithTitle:@"" target:owner action:@selector(buttonAction:)];
            hit.identifier = @"edit";
            hit.bordered = NO;
            hit.frame = view.frame;
            hit.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
            hit.transparent = YES;
            [card addSubview:hit];

            // 三个圆形按钮分置角落：关=右上，编辑=左下，钉=右下（默认隐藏，悬停才出）
            const CGFloat inset = 8;
            NSButton *closeBtn = makeOverlayButton(owner, @"close", @"xmark");
            NSButton *editBtn = makeOverlayButton(owner, @"edit", @"pencil");
            NSButton *pinBtn = makeOverlayButton(owner, @"pin", @"pin");
            closeBtn.alphaValue = 0;
            editBtn.alphaValue = 0;
            pinBtn.alphaValue = 0;
            owner.closeButton = closeBtn;
            owner.editButton = editBtn;
            owner.pinButton = pinBtn;
            [card addSubview:closeBtn];
            [card addSubview:editBtn];
            [card addSubview:pinBtn];
            [NSLayoutConstraint activateConstraints:@[
                [closeBtn.trailingAnchor constraintEqualToAnchor:card.trailingAnchor constant:-inset],
                [closeBtn.topAnchor constraintEqualToAnchor:card.topAnchor constant:inset],
                [editBtn.leadingAnchor constraintEqualToAnchor:card.leadingAnchor constant:inset],
                [editBtn.bottomAnchor constraintEqualToAnchor:card.bottomAnchor constant:-inset],
                [pinBtn.trailingAnchor constraintEqualToAnchor:card.trailingAnchor constant:-inset],
                [pinBtn.bottomAnchor constraintEqualToAnchor:card.bottomAnchor constant:-inset],
            ]];
            [card addSubview:badge];

            // 悬停追踪：进入才显示遮罩与控件
            NSTrackingArea *hoverArea = [[NSTrackingArea alloc] initWithRect:NSZeroRect
                options:NSTrackingInVisibleRect | NSTrackingActiveAlways | NSTrackingMouseEnteredAndExited
                owner:owner userInfo:nil];
            [card addTrackingArea:hoverArea];
            owner.chromeHovered = NO;

            if (cgForLayer) {
                CGImageRelease(cgForLayer);
                cgForLayer = NULL;
            }

            __weak FastyOverlayController *weakOwner = owner;
            owner.spaceArmed = NO;
            owner.keyMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown handler:^NSEvent *(NSEvent *event) {
                FastyOverlayController *strong = weakOwner;
                if (!strong || !strong.window.isVisible || strong.actionLocked) return event;

                NSEventModifierFlags mods = event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask;
                BOOL hasChord = (mods & (NSEventModifierFlagCommand | NSEventModifierFlagControl
                    | NSEventModifierFlagOption | NSEventModifierFlagFunction)) != 0;

                // 已解除或非最新：空格不再唤出；悬停时仍可用 Esc 关卡
                if (!strong.spaceArmed || ![strong isNewestInQueue]) {
                    if (event.keyCode == 49) {
                        FastyOverlayLog(@"local 空格忽略 armed=%d newest=%d id=%@",
                            strong.spaceArmed, strong.isNewestInQueue, strong.identifier);
                        return event;
                    }
                    if (event.keyCode == 53 && !strong.animating && [strong isPointerInside]
                        && [strong isNewestInQueue]) {
                        FastyOverlayLog(@"local Esc → close id=%@（悬停）", strong.identifier);
                        [strong fire:@"close"];
                        return nil;
                    }
                    return event;
                }

                if (event.keyCode == 49) {
                    if (hasChord) {
                        FastyOverlayLog(@"local 修饰空格永久解除 id=%@", strong.identifier);
                        [strong disarmKeyboard];
                        return event;
                    }
                    FastyOverlayLog(@"local 空格 → edit id=%@", strong.identifier);
                    [strong fire:@"edit"];
                    return nil;
                }
                if (event.keyCode == 53) {
                    FastyOverlayLog(@"local Esc → close id=%@", strong.identifier);
                    [strong fire:@"close"];
                    return nil;
                }
                // 其它按键：永久解除空格武装，事件继续交给前台输入
                FastyOverlayLog(@"local 其它键永久解除空格 keyCode=%u id=%@", event.keyCode, strong.identifier);
                [strong disarmKeyboard];
                return event;
            }];

            NSString *key = owner.identifier.length ? owner.identifier : [[NSUUID UUID] UUIDString];
            owner.identifier = key;
            // 飞入期间跳过 relayout，避免被立刻摆到终点
            owner.animating = YES;
            FastyOverlays[key] = owner;
            [FastyOverlayOrder addObject:key];

            // 先把旧卡挪到新位置，再飞入最新一张
            fasty_overlay_relayout(YES);

            [panel setFrame:fromRect display:YES];
            [panel orderFrontRegardless];
            FastyOverlayLog(@"show 飞入 id=%@ from={%.0f,%.0f %.0fx%.0f} to={%.0f,%.0f %.0fx%.0f} queue=%ld",
                key, fromRect.origin.x, fromRect.origin.y, fromRect.size.width, fromRect.size.height,
                finalFrame.origin.x, finalFrame.origin.y, finalFrame.size.width, finalFrame.size.height,
                (long)FastyOverlayOrder.count);

            [owner animateFlyInTo:finalFrame then:^{
                if (owner.actionLocked || owner.silentClose) return;
                refreshShadowPath();
                [owner startAutoCloseTimer];
            }];
            // 截完立刻武装空格，不等飞入结束；其它按键会永久解除
            [owner armKeyboardAfterDelay];
            return 0;
        } @catch (NSException *exception) {
            if (image) CGImageRelease(image);
            if (cgForLayer) CGImageRelease(cgForLayer);
            FastyOverlayLog(@"创建失败: %@", exception.name);
            return 1;
        }
    }
}

void fasty_overlay_close(const char *identifier) {
    if (!identifier) return;
    NSCAssert(NSThread.isMainThread, @"Overlay close requires main thread");
    NSString *key = [NSString stringWithUTF8String:identifier];
    FastyOverlayController *owner = FastyOverlays[key];
    if (!owner) {
        FastyOverlayLog(@"close 找不到 id=%@", key);
        return;
    }
    FastyOverlayLog(@"close 请求 id=%@", key);
    owner.silentClose = NO;
    [owner.window close];
}

void fasty_overlay_close_all(void) {
    NSCAssert(NSThread.isMainThread, @"Overlay close-all requires main thread");
    if (!FastyOverlays.count) return;
    FastyOverlayLog(@"close_all count=%lu", (unsigned long)FastyOverlays.count);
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
