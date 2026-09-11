// @author ixxxxoooo
// 原生截图覆盖层 — 阶段二：原位编辑标注视图（Snipaste 风格）
// 选区内容 1:1 冻结显示，悬浮工具栏下方，标注直接绘制在选区内。
#import "capture-overlay.h"
#import <ImageIO/ImageIO.h>
#import <CoreImage/CoreImage.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

// 工具栏尺寸：参考常见截图工具（白底方角条、加高）
static const CGFloat kTBBtn = 36.0;
static const CGFloat kTBMinH = 48.0;
static const CGFloat kTBPadX = 12.0;
static const CGFloat kTBPadY = 6.0;
static const CGFloat kTBSepH = 28.0;

/// 生成规范尺寸的 SF Symbol 模板图（常见截图工具栏观感）；主名失败时尝试备选
static NSImage *tbSymbol(NSString *name, CGFloat pointSize) {
    if (name.length == 0)
        return nil;
    NSImage *img = [NSImage imageWithSystemSymbolName:name accessibilityDescription:nil];
    // 旧系统备选：部分符号仅较新 macOS 可用
    if (!img) {
        static NSDictionary<NSString *, NSString *> *fallbacks = nil;
        if (!fallbacks) {
            fallbacks = @{
                @"oval": @"circle",
                @"character.textbox": @"textformat",
                @"squareshape.split.3x3": @"square.grid.3x3",
                @"eraser.fill": @"eraser",
                @"drop.fill": @"drop",
                @"paintbrush.pointed.fill": @"paintbrush.fill",
                @"doc.on.clipboard": @"doc.on.doc",
                @"pin.fill": @"pin",
                @"paintpalette.fill": @"paintpalette",
                @"1.circle.fill": @"a.circle.fill",
            };
        }
        NSString *alt = fallbacks[name];
        if (alt.length > 0)
            img = [NSImage imageWithSystemSymbolName:alt accessibilityDescription:nil];
    }
    if (!img)
        return nil;
    NSImageSymbolConfiguration *cfg =
        [NSImageSymbolConfiguration configurationWithPointSize:pointSize
                                                        weight:NSFontWeightMedium
                                                         scale:NSImageSymbolScaleMedium];
    NSImage *configured = [img imageWithSymbolConfiguration:cfg];
    if (configured) {
        configured.template = YES;
        return configured;
    }
    img.template = YES;
    return img;
}

static NSButton *makeEditorButton(NSString *symbol, NSString *tooltip, SEL action, id target) {
    NSButton *button = [NSButton new];
    button.bezelStyle = NSBezelStyleShadowlessSquare; // 方角点击区
    button.bordered = NO;
    button.wantsLayer = YES;
    button.layer.cornerRadius = 6;
    if (symbol.length > 0) {
        button.image = tbSymbol(symbol, 16.0);
        button.imagePosition = NSImageOnly;
        // 白底工具栏用深色图标
        button.contentTintColor = [NSColor colorWithCalibratedWhite:0.22 alpha:1.0];
    }
    button.toolTip = tooltip;
    button.target = target;
    button.action = action;
    button.translatesAutoresizingMaskIntoConstraints = NO;
    [button.widthAnchor constraintEqualToConstant:kTBBtn].active = YES;
    [button.heightAnchor constraintEqualToConstant:kTBBtn].active = YES;
    return button;
}

@implementation FastyScreenshotEditorView {
    NSImage *_image;
    NSInteger _pixelW;
    NSInteger _pixelH;
    NSRect _imageRect; // 全屏冻结图逻辑矩形（顶左原点，flipped 视图）
    NSRect _sel;       // 选区（物理像素，顶左原点）
    NSTrackingArea *_tracking;
    BOOL _dragging;
    NSPoint _startPoint; // 物理像素
    NSPoint _currentPoint;
    FastyShape *_pending;
    NSMutableArray<NSValue *> *_penPoints;
    NSTextField *_textField;
    NSStackView *_toolbar;
    BOOL _toolbarVisible;
    int _toolbarLayoutRetries;
    BOOL _closed;
    BOOL _fillEnabled;
    BOOL _erasing;
    NSButton *_fillButton;
    NSButton *_colorButton;   // 颜色入口（图标风格与其它按钮一致，不染色）
    NSButton *_widthButton;   // 收起的线宽入口
    NSInteger _nextStepNumber; // 步骤序号自增
    FastyShape *_selectedText; // 当前选中的文字（可拖拽/缩放）
    NSInteger _textEditMode;   // 0无 1移动 2缩放
    NSPoint _textDragStart;
    NSRect _textRectStart;
    CGFloat _textFontStart;
    NSMutableArray<FastyShape *> *_erasedShapes;
    BOOL _exportCTMFlipped; // 导出时手动 Y 翻转后，文字需再反翻转正向
}

- (BOOL)isFlipped { return YES; }
- (BOOL)acceptsFirstResponder { return YES; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)viewDidMoveToWindow {
    [self.window makeFirstResponder:self];
    [self layoutToolbar];
}
- (void)setFrameSize:(NSSize)newSize {
    [super setFrameSize:newSize];
    [self layoutToolbar];
}
- (BOOL)isOpaque { return NO; }
- (CGFloat)sf { return self.scale > 0 ? self.scale : 2.0; }

// 选区在视图中的逻辑矩形（flipped，顶左原点）
- (CGRect)selectionViewRect {
    return CGRectMake(_sel.origin.x / self.sf, _sel.origin.y / self.sf,
                      _sel.size.width / self.sf, _sel.size.height / self.sf);
}

- (instancetype)initWithRegion:(NSRect)region image:(void *)cgImage
                       originX:(int)ox originY:(int)oy scale:(double)sf
                      callback:(FastyOverlayCallback)cb {
    CGImageRef full = (CGImageRef)cgImage;
    if (!full)
        return nil;
    CGFloat safeSf = sf > 0.5 ? sf : 2.0;
    _pixelW = CGImageGetWidth(full);
    _pixelH = CGImageGetHeight(full);
    // 逻辑点尺寸须与覆盖层 bounds 一致（勿用像素当点，否则选区/工具栏错位）
    NSSize logical = NSMakeSize(_pixelW / safeSf, _pixelH / safeSf);
    _image = [[NSImage alloc] initWithCGImage:full size:logical];
    self = [super initWithFrame:NSMakeRect(0, 0, logical.width, logical.height)];
    if (self) {
        self.scale = safeSf;
        self.tool = FastyToolRect;
        self.color = NSColor.redColor;
        self.lineWidth = 3.0;
        self.shapes = [NSMutableArray new];
        self.undoStack = [NSMutableArray new];
        self.redoStack = [NSMutableArray new];
        self.callback = cb;
        _sel = region;
        _imageRect = NSMakeRect(0, 0, logical.width, logical.height);
        _penPoints = [NSMutableArray new];
        _erasedShapes = [NSMutableArray new];
        _nextStepNumber = 1;
        _fillEnabled = NO;
        [self buildToolbar];
    }
    return self;
}

- (void)buildToolbar {
    _toolbar = [NSStackView new];
    _toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    _toolbar.spacing = 2;
    _toolbar.alignment = NSLayoutAttributeCenterY;
    _toolbar.edgeInsets = NSEdgeInsetsMake(kTBPadY, kTBPadX, kTBPadY, kTBPadX);
    _toolbar.translatesAutoresizingMaskIntoConstraints = NO;
    _toolbar.wantsLayer = YES;
    _toolbar.layer.backgroundColor = [NSColor colorWithCalibratedWhite:1.0 alpha:0.98].CGColor;
    _toolbar.layer.cornerRadius = 10;
    _toolbar.layer.masksToBounds = NO;
    _toolbar.layer.borderWidth = 1;
    _toolbar.layer.borderColor = [NSColor colorWithCalibratedWhite:0.0 alpha:0.10].CGColor;
    _toolbar.shadow = [NSShadow new];
    _toolbar.shadow.shadowColor = [NSColor colorWithCalibratedWhite:0 alpha:0.22];
    _toolbar.shadow.shadowBlurRadius = 10;
    _toolbar.shadow.shadowOffset = NSMakeSize(0, -2);
    [_toolbar.heightAnchor constraintGreaterThanOrEqualToConstant:kTBMinH].active = YES;

    // 精简工具：矩形 / 椭圆 / 箭头 / 画笔 / 文字 / 步骤 / 马赛克 / 橡皮
    // 去掉直线（箭头可替代）、高亮、模糊（与马赛克重叠且效果差）、清空、填充常驻
    NSArray<NSArray *> *tools = @[
        @[@"rectangle", @"矩形", @(FastyToolRect)],
        @[@"oval", @"椭圆", @(FastyToolCircle)],
        @[@"arrow.up.right", @"箭头", @(FastyToolArrow)],
        @[@"pencil", @"画笔", @(FastyToolPen)],
        @[@"textformat", @"文字", @(FastyToolText)],
        @[@"1.circle.fill", @"步骤序号", @(FastyToolStep)],
        @[@"squareshape.split.3x3", @"马赛克", @(FastyToolMosaic)],
        @[@"eraser.fill", @"橡皮", @(FastyToolEraser)],
    ];
    for (NSArray *item in tools) {
        NSButton *b = makeEditorButton(item[0], item[1], @selector(selectTool:), self);
        b.tag = [item[2] integerValue];
        [_toolbar addArrangedSubview:b];
    }
    [_toolbar addArrangedSubview:[self separator]];

    [_toolbar addArrangedSubview:makeEditorButton(@"arrow.uturn.backward", @"撤销", @selector(undo), self)];
    [_toolbar addArrangedSubview:makeEditorButton(@"arrow.uturn.forward", @"重做", @selector(redo), self)];
    [_toolbar addArrangedSubview:[self separator]];

    // 颜色：调色盘图标，点开中文菜单（无英文）
    _colorButton = makeEditorButton(@"paintpalette.fill", @"颜色", @selector(showColorMenu:), self);
    [self refreshColorButton];
    [_toolbar addArrangedSubview:_colorButton];

    _widthButton = makeEditorButton(@"circle.fill", @"线宽", @selector(showWidthMenu:), self);
    _widthButton.image = tbSymbol(@"circle.fill", 10.0);
    [_toolbar addArrangedSubview:_widthButton];

    [_toolbar addArrangedSubview:[self separator]];

    // 复制（复制后退出）/ 保存 / 钉住 / 关闭
    [_toolbar addArrangedSubview:makeEditorButton(@"doc.on.clipboard", @"复制并退出", @selector(copyImage), self)];
    [_toolbar addArrangedSubview:makeEditorButton(@"square.and.arrow.down", @"保存", @selector(saveImage), self)];
    [_toolbar addArrangedSubview:makeEditorButton(@"pin.fill", @"钉在桌面", @selector(pinImage), self)];
    [_toolbar addArrangedSubview:makeEditorButton(@"xmark", @"关闭", @selector(closeView), self)];

    _toolbar.translatesAutoresizingMaskIntoConstraints = YES;
    [self addSubview:_toolbar];
    _toolbarVisible = YES;
    [self layoutToolbar];
    [self setToolbarHighlighted];
}

// 工具栏贴在选区下边缘水平居中；下方空间不够才翻到上方；钳在屏幕内不乱飘
- (void)layoutToolbar {
    if (!_toolbar || _toolbar.isHidden)
        return;
    CGRect selV = [self selectionViewRect];
    const CGFloat margin = 8.0;
    const CGFloat gap = 6.0;
    [_toolbar layoutSubtreeIfNeeded];
    NSSize size = _toolbar.fittingSize;
    if (size.height < kTBMinH)
        size.height = kTBMinH;
    if (size.width < 1 || size.height < 1) {
        if (_toolbarLayoutRetries < 8 && self.window) {
            _toolbarLayoutRetries += 1;
            dispatch_async(dispatch_get_main_queue(), ^{
                [self layoutToolbar];
            });
        }
        return;
    }
    _toolbarLayoutRetries = 0;
    CGFloat x = CGRectGetMidX(selV) - size.width / 2.0;
    CGFloat yBelow = CGRectGetMaxY(selV) + gap;
    CGFloat yAbove = selV.origin.y - size.height - gap;
    BOOL canBelow = (yBelow + size.height <= self.bounds.size.height - margin);
    CGFloat y = canBelow ? yBelow : yAbove;
    x = MAX(margin, MIN(x, self.bounds.size.width - size.width - margin));
    y = MAX(margin, MIN(y, self.bounds.size.height - size.height - margin));
    _toolbar.frame = NSMakeRect(floor(x), floor(y), ceil(size.width), ceil(size.height));
}

// Space：显示/隐藏工具栏（Snipaste 语义）
- (void)toggleToolbar {
    _toolbarVisible = !_toolbarVisible;
    _toolbar.hidden = !_toolbarVisible;
}

- (NSView *)separator {
    NSView *sep = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 1, kTBSepH)];
    sep.wantsLayer = YES;
    sep.layer.backgroundColor = [NSColor colorWithCalibratedWhite:0.0 alpha:0.14].CGColor;
    sep.translatesAutoresizingMaskIntoConstraints = NO;
    [sep.widthAnchor constraintEqualToConstant:1].active = YES;
    [sep.heightAnchor constraintEqualToConstant:kTBSepH].active = YES;
    // 左右留一点空隙，分组更清晰
    NSView *wrap = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 9, kTBSepH)];
    wrap.translatesAutoresizingMaskIntoConstraints = NO;
    [wrap.widthAnchor constraintEqualToConstant:9].active = YES;
    [wrap.heightAnchor constraintEqualToConstant:kTBSepH].active = YES;
    [wrap addSubview:sep];
    sep.frame = NSMakeRect(4, 0, 1, kTBSepH);
    return wrap;
}

- (void)selectTool:(NSButton *)sender {
    self.tool = sender.tag;
    [self setToolbarHighlighted];
}

/// 颜色按钮保持与其它工具相同的深色图标，不随选色染色
- (void)refreshColorButton {
    if (!_colorButton)
        return;
    NSColor *idle = [NSColor colorWithCalibratedWhite:0.22 alpha:1.0];
    _colorButton.contentTintColor = idle;
}

/// 弹出颜色菜单（全部中文，无英文）
- (void)showColorMenu:(NSButton *)sender {
    NSMenu *menu = [NSMenu new];
    NSArray *items = @[
        @[@"红色", NSColor.redColor],
        @[@"橙色", NSColor.orangeColor],
        @[@"黄色", NSColor.yellowColor],
        @[@"绿色", NSColor.systemGreenColor],
        @[@"蓝色", NSColor.systemBlueColor],
        @[@"紫色", NSColor.systemPurpleColor],
        @[@"白色", NSColor.whiteColor],
        @[@"黑色", NSColor.blackColor],
    ];
    NSInteger idx = 0;
    for (NSArray *item in items) {
        NSMenuItem *mi = [[NSMenuItem alloc] initWithTitle:item[0]
                                                    action:@selector(pickPaletteColor:)
                                             keyEquivalent:@""];
        mi.target = self;
        mi.tag = idx++;
        NSImage *dot = [NSImage imageWithSize:NSMakeSize(14, 14) flipped:NO drawingHandler:^BOOL(NSRect dst) {
            [(NSColor *)item[1] setFill];
            [[NSBezierPath bezierPathWithOvalInRect:NSInsetRect(dst, 1, 1)] fill];
            return YES;
        }];
        mi.image = dot;
        [menu addItem:mi];
    }
    [menu addItem:[NSMenuItem separatorItem]];
    NSMenuItem *fill = [[NSMenuItem alloc] initWithTitle:(_fillEnabled ? @"关闭填充" : @"开启填充")
                                                  action:@selector(toggleFill)
                                           keyEquivalent:@""];
    fill.target = self;
    fill.state = _fillEnabled ? NSControlStateValueOn : NSControlStateValueOff;
    [menu addItem:fill];
    NSMenuItem *more = [[NSMenuItem alloc] initWithTitle:@"自定义颜色…"
                                                  action:@selector(openSystemColorPanel:)
                                           keyEquivalent:@""];
    more.target = self;
    [menu addItem:more];
    [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, sender.bounds.size.height) inView:sender];
}

- (void)pickPaletteColor:(NSMenuItem *)sender {
    NSArray<NSColor *> *palette = @[
        NSColor.redColor, NSColor.orangeColor, NSColor.yellowColor,
        NSColor.systemGreenColor, NSColor.systemBlueColor, NSColor.systemPurpleColor,
        NSColor.whiteColor, NSColor.blackColor,
    ];
    if (sender.tag >= 0 && (NSUInteger)sender.tag < palette.count) {
        self.color = palette[sender.tag];
        [self refreshColorButton];
    }
}

- (void)openSystemColorPanel:(id)sender {
    (void)sender;
    NSColorPanel *panel = NSColorPanel.sharedColorPanel;
    panel.color = self.color ?: NSColor.redColor;
    panel.target = self;
    panel.action = @selector(systemColorPanelChanged:);
    [panel orderFront:nil];
}

- (void)systemColorPanelChanged:(NSColorPanel *)panel {
    self.color = panel.color;
    [self refreshColorButton];
}

/// 弹出线宽菜单
- (void)showWidthMenu:(NSButton *)sender {
    NSMenu *menu = [NSMenu new];
    NSArray *widths = @[
        @[@"细", @2],
        @[@"中", @4],
        @[@"粗", @8],
    ];
    for (NSArray *item in widths) {
        NSMenuItem *mi = [[NSMenuItem alloc] initWithTitle:item[0]
                                                    action:@selector(pickLineWidth:)
                                             keyEquivalent:@""];
        mi.target = self;
        mi.tag = [item[1] integerValue];
        if (fabs(self.lineWidth - [item[1] doubleValue]) < 0.1)
            mi.state = NSControlStateValueOn;
        [menu addItem:mi];
    }
    [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, sender.bounds.size.height) inView:sender];
}

- (void)pickLineWidth:(NSMenuItem *)sender {
    self.lineWidth = sender.tag;
}

- (void)selectColor:(NSButton *)sender {
    // 兼容旧入口；主栏色板已收起
    static NSArray<NSColor *> *palette = nil;
    if (!palette) {
        palette = @[
            NSColor.redColor, NSColor.orangeColor, NSColor.yellowColor,
            NSColor.systemGreenColor, NSColor.systemBlueColor, NSColor.systemPurpleColor,
            NSColor.whiteColor, NSColor.blackColor,
        ];
    }
    NSInteger index = sender.tag - 1000;
    if (index >= 0 && (NSUInteger)index < palette.count) {
        self.color = palette[index];
        [self refreshColorButton];
    }
}
- (void)selectLineWidth:(NSButton *)sender {
    self.lineWidth = sender.tag;
}
// 填充开关（矩形/椭圆）
- (void)toggleFill {
    _fillEnabled = !_fillEnabled;
}
- (void)colorWellChanged:(NSColorWell *)sender {
    self.color = sender.color;
    [self refreshColorButton];
}
// 滚轮 / [ ] 调整线宽（Snipaste 语义）
- (void)stepLineWidth:(NSInteger)delta {
    CGFloat widths[] = {2.0, 4.0, 8.0};
    NSInteger idx = 0;
    for (NSInteger i = 0; i < 3; i++) {
        if (fabs(self.lineWidth - widths[i]) < 0.1) {
            idx = i;
            break;
        }
    }
    idx = MAX(0, MIN(2, idx + delta));
    self.lineWidth = widths[idx];
}
- (void)scrollWheel:(NSEvent *)event {
    if (fabs(event.scrollingDeltaY) < 0.1) {
        [super scrollWheel:event];
        return;
    }
    [self stepLineWidth:event.scrollingDeltaY > 0 ? 1 : -1];
}
- (void)setToolbarHighlighted {
    NSColor *idle = [NSColor colorWithCalibratedWhite:0.22 alpha:1.0];
    NSColor *active = [NSColor colorWithCalibratedRed:0.10 green:0.55 blue:0.95 alpha:1.0];
    for (NSView *view in _toolbar.arrangedSubviews) {
        if (![view isKindOfClass:NSButton.class])
            continue;
        NSButton *button = (NSButton *)view;
        if (button.action != @selector(selectTool:))
            continue;
        BOOL selected = button.tag == self.tool;
        button.wantsLayer = YES;
        button.layer.cornerRadius = 6; // 与圆角工具栏协调
        button.layer.backgroundColor = selected
            ? [NSColor colorWithCalibratedRed:0.10 green:0.55 blue:0.95 alpha:0.12].CGColor
            : [NSColor clearColor].CGColor;
        button.contentTintColor = selected ? active : idle;
    }
}

- (void)updateTrackingAreas {
    if (_tracking)
        [self removeTrackingArea:_tracking];
    _tracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect
                                             options:(NSTrackingMouseMoved | NSTrackingActiveAlways | NSTrackingInVisibleRect)
                                               owner:self
                                            userInfo:nil];
    [self addTrackingArea:_tracking];
    [super updateTrackingAreas];
}

// 事件坐标 → 物理像素（全屏冻结图顶左）；夹取到选区内，避免标注越界
- (NSPoint)imagePoint:(NSEvent *)event {
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    NSPoint ip = NSMakePoint(p.x * self.sf, p.y * self.sf);
    ip.x = MAX(_sel.origin.x, MIN(CGRectGetMaxX(_sel), ip.x));
    ip.y = MAX(_sel.origin.y, MIN(CGRectGetMaxY(_sel), ip.y));
    return ip;
}

- (void)pushUndo {
    FastyShape *last = [self.shapes lastObject];
    if (last) {
        [self.undoStack addObject:last];
        if (self.undoStack.count > 60)
            [self.undoStack removeObjectAtIndex:0];
    }
    [self.redoStack removeAllObjects];
}

- (void)undo {
    // 优先恢复被橡皮擦除的形状
    if (_erasedShapes.count) {
        FastyShape *shape = [_erasedShapes lastObject];
        [_erasedShapes removeLastObject];
        [self.shapes addObject:shape];
        self.needsDisplay = YES;
        return;
    }
    FastyShape *last = [self.shapes lastObject];
    if (!last)
        return;
    [self.redoStack addObject:last];
    [self.shapes removeLastObject];
    self.needsDisplay = YES;
}

- (void)redo {
    FastyShape *last = [self.redoStack lastObject];
    if (!last)
        return;
    [self.shapes addObject:last];
    [self.redoStack removeLastObject];
    self.needsDisplay = YES;
}

- (void)clearAll {
    if (self.shapes.count) {
        [self.undoStack addObjectsFromArray:self.shapes];
        [self.shapes removeAllObjects];
    }
    self.needsDisplay = YES;
}

// ───────────────────────── 文字工具 ─────────────────────────
/// 文字在视图坐标下的包围盒
- (NSRect)textViewRect:(FastyShape *)shape {
    CGFloat fontPts = shape.fontSize > 0 ? shape.fontSize : 16.0;
    NSDictionary *attrs = @{
        NSFontAttributeName: [NSFont systemFontOfSize:fontPts],
        NSForegroundColorAttributeName: shape.color ?: NSColor.redColor,
    };
    NSSize ts = [(shape.text ?: @"") sizeWithAttributes:attrs];
    return NSMakeRect(shape.rect.origin.x / self.sf, shape.rect.origin.y / self.sf,
                      MAX(ts.width + 8, 20), MAX(ts.height + 4, 18));
}

- (FastyShape *)textShapeAtViewPoint:(NSPoint)vp {
    for (NSInteger i = (NSInteger)self.shapes.count - 1; i >= 0; i--) {
        FastyShape *shape = self.shapes[i];
        if (shape.kind != FastyToolText || !shape.text.length)
            continue;
        if (NSPointInRect(vp, NSInsetRect([self textViewRect:shape], -4, -4)))
            return shape;
    }
    return nil;
}

- (BOOL)isTextResizeHandle:(NSPoint)vp forShape:(FastyShape *)shape {
    NSRect r = [self textViewRect:shape];
    NSRect handle = NSMakeRect(NSMaxX(r) - 5, NSMaxY(r) - 5, 12, 12);
    return NSPointInRect(vp, handle);
}

- (void)beginTextAt:(NSEvent *)event {
    if (_textField) {
        [_textField removeFromSuperview];
        _textField = nil;
    }
    _selectedText = nil;
    _textEditMode = 0;
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _textField = [[NSTextField alloc] initWithFrame:NSMakeRect(p.x, p.y, 220, 28)];
    _textField.delegate = self;
    _textField.font = [NSFont systemFontOfSize:16];
    _textField.textColor = self.color;
    _textField.bezeled = NO;
    _textField.drawsBackground = NO;
    _textField.placeholderString = @"";
    [self addSubview:_textField];
    [self.window makeFirstResponder:_textField];
    self.needsDisplay = YES;
}

- (BOOL)control:(NSControl *)control textShouldEndEditing:(NSText *)fieldEditor {
    return YES;
}

- (void)controlTextDidEndEditing:(NSNotification *)notification {
    NSString *text = _textField.stringValue;
    if (text.length) {
        NSPoint origin = NSMakePoint(_textField.frame.origin.x * self.sf,
                                     _textField.frame.origin.y * self.sf);
        FastyShape *shape = [FastyShape new];
        shape.kind = FastyToolText;
        shape.color = self.color;
        shape.lineWidth = 1.0;
        shape.fontSize = 16.0;
        NSDictionary *attrs = @{ NSFontAttributeName: [NSFont systemFontOfSize:16] };
        NSSize ts = [text sizeWithAttributes:attrs];
        shape.rect = NSMakeRect(origin.x, origin.y, ts.width * self.sf, ts.height * self.sf);
        shape.text = text;
        [self.shapes addObject:shape];
        [self pushUndo];
        _selectedText = shape;
        self.needsDisplay = YES;
    }
    [_textField removeFromSuperview];
    _textField = nil;
    [self.window makeFirstResponder:self];
}

// ───────────────────────── 橡皮工具（笔刷路径，擦到哪哪消失） ─────────────────────────
- (BOOL)isBrushTool:(FastyTool)tool {
    return tool == FastyToolPen || tool == FastyToolMosaic || tool == FastyToolEraser;
}

// ───────────────────────── 鼠标事件 ─────────────────────────
- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    [self.window makeFirstResponder:self];
    NSPoint vp = [self convertPoint:event.locationInWindow fromView:nil];
    if (!CGRectContainsPoint([self selectionViewRect], vp))
        return;

    // 已有文字：再次点击可选中并拖拽/缩放（文字工具下）
    FastyShape *hitText = [self textShapeAtViewPoint:vp];
    if (self.tool == FastyToolText && hitText) {
        _selectedText = hitText;
        _textDragStart = vp;
        _textRectStart = hitText.rect;
        _textFontStart = hitText.fontSize > 0 ? hitText.fontSize : 16.0;
        _textEditMode = [self isTextResizeHandle:vp forShape:hitText] ? 2 : 1;
        self.needsDisplay = YES;
        return;
    }
    if (_selectedText && self.tool == FastyToolText && !hitText) {
        // 点空白：取消选中并新建文字
        _selectedText = nil;
        _textEditMode = 0;
    }

    if (self.tool == FastyToolText) {
        [self beginTextAt:event];
        return;
    }
    if (self.tool == FastyToolStep) {
        _selectedText = nil;
        [self placeStepAt:event];
        return;
    }

    _selectedText = nil;
    _textEditMode = 0;
    _dragging = YES;
    _startPoint = [self imagePoint:event];
    _currentPoint = _startPoint;
    _pending = [FastyShape new];
    _pending.kind = self.tool;
    _pending.color = self.color;
    _pending.lineWidth = self.lineWidth;
    _pending.filled = (self.tool == FastyToolRect || self.tool == FastyToolCircle) && _fillEnabled;
    _pending.fillAlpha = _fillEnabled ? 0.3 : 0.0;
    _pending.highlightAlpha = (self.tool == FastyToolHighlight) ? 0.35 : 0.0;
    _penPoints = [NSMutableArray arrayWithObject:[NSValue valueWithPoint:_startPoint]];
    if ([self isBrushTool:self.tool])
        _pending.points = _penPoints;
    self.needsDisplay = YES;
}

/// 单击放置步骤序号（1、2、3…）
- (void)placeStepAt:(NSEvent *)event {
    NSPoint ip = [self imagePoint:event];
    CGFloat r = 14.0 * self.sf;
    FastyShape *shape = [FastyShape new];
    shape.kind = FastyToolStep;
    shape.color = self.color ?: NSColor.systemRedColor;
    shape.lineWidth = self.lineWidth;
    shape.stepNumber = _nextStepNumber++;
    shape.rect = NSMakeRect(ip.x - r, ip.y - r, r * 2, r * 2);
    [self.shapes addObject:shape];
    [self pushUndo];
    self.needsDisplay = YES;
}

// 按工具类型刷新待绘制几何，保证拖拽过程有实时预览
- (void)updatePendingGeometry {
    if (!_pending)
        return;
    if ([self isBrushTool:self.tool]) {
        _pending.points = _penPoints;
        // 用点集包围盒方便调试/导出裁剪参考
        if (_penPoints.count) {
            NSPoint p0 = [_penPoints[0] pointValue];
            CGFloat minX = p0.x, minY = p0.y, maxX = p0.x, maxY = p0.y;
            for (NSValue *v in _penPoints) {
                NSPoint p = v.pointValue;
                minX = MIN(minX, p.x); minY = MIN(minY, p.y);
                maxX = MAX(maxX, p.x); maxY = MAX(maxY, p.y);
            }
            CGFloat pad = MAX(12, self.lineWidth * 4) * self.sf;
            _pending.rect = NSMakeRect(minX - pad, minY - pad, (maxX - minX) + pad * 2, (maxY - minY) + pad * 2);
        }
        return;
    }
    // 线/箭头保留方向：origin=起点，size=终点相对位移（允许为负）
    if (self.tool == FastyToolLine || self.tool == FastyToolArrow) {
        _pending.rect = NSMakeRect(_startPoint.x, _startPoint.y,
                                   _currentPoint.x - _startPoint.x,
                                   _currentPoint.y - _startPoint.y);
        return;
    }
    _pending.rect = [self normalizedRectFrom:_startPoint to:_currentPoint];
}

- (void)mouseDragged:(NSEvent *)event {
    NSPoint vp = [self convertPoint:event.locationInWindow fromView:nil];
    if (_textEditMode && _selectedText) {
        CGFloat dx = (vp.x - _textDragStart.x) * self.sf;
        CGFloat dy = (vp.y - _textDragStart.y) * self.sf;
        if (_textEditMode == 1) {
            _selectedText.rect = NSMakeRect(_textRectStart.origin.x + dx,
                                            _textRectStart.origin.y + dy,
                                            _textRectStart.size.width,
                                            _textRectStart.size.height);
        } else if (_textEditMode == 2) {
            CGFloat delta = (vp.x - _textDragStart.x) + (vp.y - _textDragStart.y);
            CGFloat next = MAX(10.0, MIN(96.0, _textFontStart + delta * 0.35));
            _selectedText.fontSize = next;
            NSDictionary *attrs = @{ NSFontAttributeName: [NSFont systemFontOfSize:next] };
            NSSize ts = [(_selectedText.text ?: @"") sizeWithAttributes:attrs];
            _selectedText.rect = NSMakeRect(_selectedText.rect.origin.x,
                                            _selectedText.rect.origin.y,
                                            ts.width * self.sf, ts.height * self.sf);
        }
        self.needsDisplay = YES;
        return;
    }
    if (!_dragging)
        return;
    _currentPoint = [self imagePoint:event];
    if ([self isBrushTool:self.tool]) {
        // 沿轨迹插值，避免快移时橡皮/马赛克出现断层
        NSPoint last = _penPoints.count ? [_penPoints.lastObject pointValue] : _currentPoint;
        CGFloat dist = hypot(_currentPoint.x - last.x, _currentPoint.y - last.y);
        CGFloat step = MAX(4.0, self.lineWidth * self.sf * 0.6);
        if (dist > step) {
            NSInteger n = (NSInteger)ceil(dist / step);
            for (NSInteger i = 1; i <= n; i++) {
                CGFloat t = (CGFloat)i / (CGFloat)n;
                NSPoint p = NSMakePoint(last.x + (_currentPoint.x - last.x) * t,
                                        last.y + (_currentPoint.y - last.y) * t);
                [_penPoints addObject:[NSValue valueWithPoint:p]];
            }
        } else {
            [_penPoints addObject:[NSValue valueWithPoint:_currentPoint]];
        }
    }
    [self updatePendingGeometry];
    self.needsDisplay = YES;
}

- (NSRect)normalizedRectFrom:(NSPoint)a to:(NSPoint)b {
    CGFloat x = MIN(a.x, b.x), y = MIN(a.y, b.y);
    return NSMakeRect(x, y, fabs(b.x - a.x), fabs(b.y - a.y));
}

- (void)mouseUp:(NSEvent *)event {
    if (_textEditMode && _selectedText) {
        _textEditMode = 0;
        self.needsDisplay = YES;
        return;
    }
    if (!_dragging)
        return;
    _dragging = NO;
    _currentPoint = [self imagePoint:event];
    [self updatePendingGeometry];
    if ([self isBrushTool:self.tool]) {
        if (_penPoints.count < 2) {
            _pending = nil;
            self.needsDisplay = YES;
            return;
        }
    } else {
        CGFloat w = fabs(_pending.rect.size.width);
        CGFloat h = fabs(_pending.rect.size.height);
        if (w < 2 && h < 2) {
            _pending = nil;
            self.needsDisplay = YES;
            return;
        }
    }
    [self.shapes addObject:_pending];
    [self pushUndo];
    _pending = nil;
    self.needsDisplay = YES;
}

// 右键：结束当前形状
- (void)rightMouseDown:(NSEvent *)event {
    if (_dragging) {
        [self mouseUp:event];
        return;
    }
}

// ───────────────────────── 键盘快捷键 ─────────────────────────
- (void)keyDown:(NSEvent *)event {
    BOOL cmd = (event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl)) != 0;
    BOOL shift = (event.modifierFlags & NSEventModifierFlagShift) != 0;
    NSString *chars = event.charactersIgnoringModifiers.lowercaseString;
    if (event.keyCode == 53) { // Esc
        [self closeView];
        return;
    }
    if (event.keyCode == 49) { // Space：显示/隐藏工具栏
        [self toggleToolbar];
        return;
    }
    if (event.keyCode == 36) { // Enter：复制并退出
        [self copyImage];
        return;
    }
    if (cmd) {
        if ([chars isEqualToString:@"z"]) {
            if (shift)
                [self clearAll]; // Ctrl+Shift+Z：移除所有编辑
            else
                [self undo];
            return;
        }
        if ([chars isEqualToString:@"y"]) {
            [self redo];
            return;
        }
        if ([chars isEqualToString:@"c"]) {
            [self copyImage]; // 复制并退出
            return;
        }
        if ([chars isEqualToString:@"s"]) {
            if (shift)
                [self quickSave];
            else
                [self saveImage];
            return;
        }
    }
    if (!cmd && [chars isEqualToString:@"["]) {
        [self stepLineWidth:-1];
        return;
    }
    if (!cmd && [chars isEqualToString:@"]"]) {
        [self stepLineWidth:1];
        return;
    }
    if (!cmd && [chars isEqualToString:@"1"]) {
        self.lineWidth = 2;
        return;
    }
    if (!cmd && [chars isEqualToString:@"2"]) {
        self.lineWidth = 4;
        return;
    }
    if (!cmd && [chars isEqualToString:@"3"]) {
        self.lineWidth = 8;
        return;
    }
    if (!cmd) {
        if ([chars isEqualToString:@"r"]) {
            self.tool = FastyToolRect;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"o"]) {
            self.tool = FastyToolCircle;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"a"]) {
            self.tool = FastyToolArrow;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"p"]) {
            self.tool = FastyToolPen;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"t"]) {
            self.tool = FastyToolText;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"n"]) {
            self.tool = FastyToolStep;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"m"]) {
            self.tool = FastyToolMosaic;
            [self setToolbarHighlighted];
            return;
        }
        if ([chars isEqualToString:@"e"]) {
            self.tool = FastyToolEraser;
            [self setToolbarHighlighted];
            return;
        }
    }
    [super keyDown:event];
}

// ───────────────────────── 绘制 ─────────────────────────
- (void)drawRect:(NSRect)dirtyRect {
    NSRect bounds = self.bounds;
    // 底图由同级 NSImageView 绘制（与阶段一一致）；仅当无底图兄弟时才自行画出冻结帧
    BOOL hasBgSibling = NO;
    for (NSView *sib in self.superview.subviews) {
        if (sib != self && [sib isKindOfClass:NSImageView.class]) {
            hasBgSibling = YES;
            break;
        }
    }
    if (!hasBgSibling) {
        CGImageRef img = [_image CGImageForProposedRect:NULL context:nil hints:nil];
        if (img) {
            CGContextRef ctx = [[NSGraphicsContext currentContext] CGContext];
            if (ctx) {
                CGContextSaveGState(ctx);
                CGContextTranslateCTM(ctx, 0, bounds.size.height);
                CGContextScaleCTM(ctx, 1, -1);
                CGContextDrawImage(ctx, CGRectMake(0, 0, bounds.size.width, bounds.size.height), img);
                CGContextRestoreGState(ctx);
            }
        }
    }
    // 选区外继续遮罩（编辑时保留周围半透明遮罩）
    CGRect v = [self selectionViewRect];
    [[NSColor colorWithCalibratedWhite:0.0 alpha:0.45] setFill];
    NSRectFillUsingOperation(NSMakeRect(0, 0, bounds.size.width, v.origin.y), NSCompositingOperationSourceOver);
    NSRectFillUsingOperation(NSMakeRect(0, CGRectGetMaxY(v), bounds.size.width,
                          bounds.size.height - CGRectGetMaxY(v)), NSCompositingOperationSourceOver);
    NSRectFillUsingOperation(NSMakeRect(0, v.origin.y, v.origin.x, v.size.height), NSCompositingOperationSourceOver);
    NSRectFillUsingOperation(NSMakeRect(CGRectGetMaxX(v), v.origin.y,
                          bounds.size.width - CGRectGetMaxX(v), v.size.height), NSCompositingOperationSourceOver);
    // 标注裁剪在选区内绘制
    [NSGraphicsContext saveGraphicsState];
    [[NSBezierPath bezierPathWithRect:v] addClip];
    for (FastyShape *shape in self.shapes)
        [self drawShape:shape];
    if (_pending)
        [self drawShape:_pending];
    // 选中文字：包围盒 + 右下角缩放柄
    if (_selectedText && _selectedText.text.length) {
        NSRect tr = [self textViewRect:_selectedText];
        [[NSColor colorWithCalibratedRed:0.10 green:0.55 blue:0.95 alpha:0.9] setStroke];
        NSBezierPath *box = [NSBezierPath bezierPathWithRect:NSInsetRect(tr, -2, -2)];
        box.lineWidth = 1.0;
        CGFloat dash[2] = {4, 3};
        [box setLineDash:dash count:2 phase:0];
        [box stroke];
        NSRect handle = NSMakeRect(NSMaxX(tr) - 4, NSMaxY(tr) - 4, 10, 10);
        [[NSColor colorWithCalibratedRed:0.10 green:0.55 blue:0.95 alpha:1] setFill];
        NSRectFill(handle);
        [[NSColor whiteColor] setStroke];
        NSFrameRect(handle);
    }
    [NSGraphicsContext restoreGraphicsState];
    // 选区边框始终保留，便于确认编辑范围
    [[NSColor colorWithCalibratedRed:0.20 green:0.84 blue:0.36 alpha:0.95] setStroke];
    NSBezierPath *border = [NSBezierPath bezierPathWithRect:v];
    border.lineWidth = 1.5;
    [border stroke];
}

- (void)drawShape:(FastyShape *)shape {
    [self drawShape:shape divisor:self.sf];
}

- (void)drawShape:(FastyShape *)shape divisor:(CGFloat)s {
    CGFloat lineW = shape.lineWidth * (self.sf / s);
    switch (shape.kind) {
        case FastyToolRect: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            [shape.color setStroke];
            NSBezierPath *p = [NSBezierPath bezierPathWithRect:r];
            p.lineWidth = lineW;
            [p stroke];
            if (shape.filled) {
                NSColor *fill = shape.fillAlpha > 0
                    ? [shape.color colorWithAlphaComponent:shape.fillAlpha]
                    : shape.color;
                [fill setFill];
                NSRectFillUsingOperation(r, NSCompositingOperationSourceAtop);
            }
            break;
        }
        case FastyToolCircle: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            if (shape.filled) {
                NSColor *fill = shape.fillAlpha > 0
                    ? [shape.color colorWithAlphaComponent:shape.fillAlpha]
                    : shape.color;
                [fill setFill];
                [[NSBezierPath bezierPathWithOvalInRect:r] fill];
            }
            [shape.color setStroke];
            NSBezierPath *p = [NSBezierPath bezierPathWithOvalInRect:r];
            p.lineWidth = lineW;
            [p stroke];
            break;
        }
        case FastyToolLine:
        case FastyToolArrow: {
            NSPoint a = NSMakePoint(shape.rect.origin.x / s, shape.rect.origin.y / s);
            NSPoint b = NSMakePoint((shape.rect.origin.x + shape.rect.size.width) / s,
                                    (shape.rect.origin.y + shape.rect.size.height) / s);
            [shape.color setStroke];
            NSBezierPath *p = [NSBezierPath bezierPath];
            [p moveToPoint:a];
            [p lineToPoint:b];
            p.lineWidth = lineW;
            p.lineCapStyle = NSLineCapStyleRound;
            [p stroke];
            if (shape.kind == FastyToolArrow) {
                double angle = atan2(b.y - a.y, b.x - a.x);
                CGFloat len = (12 + shape.lineWidth) * (self.sf / s);
                for (double side = -1; side <= 1; side += 2) {
                    double arm = angle + side * M_PI * 5.0 / 6.0;
                    NSPoint tip = NSMakePoint(b.x + cos(arm) * len, b.y + sin(arm) * len);
                    NSBezierPath *arrow = [NSBezierPath bezierPath];
                    [arrow moveToPoint:b];
                    [arrow lineToPoint:tip];
                    arrow.lineWidth = lineW;
                    arrow.lineCapStyle = NSLineCapStyleRound;
                    [arrow stroke];
                }
            }
            break;
        }
        case FastyToolPen: {
            if (shape.points.count < 2)
                break;
            [shape.color setStroke];
            NSBezierPath *p = [NSBezierPath bezierPath];
            NSPoint first = [shape.points[0] pointValue];
            [p moveToPoint:NSMakePoint(first.x / s, first.y / s)];
            for (NSValue *value in shape.points) {
                NSPoint pt = value.pointValue;
                [p lineToPoint:NSMakePoint(pt.x / s, pt.y / s)];
            }
            p.lineWidth = lineW;
            p.lineCapStyle = NSLineCapStyleRound;
            p.lineJoinStyle = NSLineJoinStyleRound;
            [p stroke];
            break;
        }
        case FastyToolText: {
            if (!shape.text.length)
                break;
            CGFloat fontPts = (shape.fontSize > 0 ? shape.fontSize : 16.0) * (self.sf / s);
            NSPoint p = NSMakePoint(shape.rect.origin.x / s, shape.rect.origin.y / s);
            NSDictionary *attrs = @{
                NSFontAttributeName: [NSFont systemFontOfSize:fontPts],
                NSForegroundColorAttributeName: shape.color ?: NSColor.redColor,
            };
            if (_exportCTMFlipped) {
                // 导出 CTM 已 Y 翻转且 isFlipped=NO：文字需局部再翻，避免倒立
                NSSize ts = [shape.text sizeWithAttributes:attrs];
                CGContextRef cg = [[NSGraphicsContext currentContext] CGContext];
                if (cg) {
                    CGContextSaveGState(cg);
                    CGContextTranslateCTM(cg, p.x, p.y);
                    CGContextScaleCTM(cg, 1.0, -1.0);
                    [shape.text drawAtPoint:NSMakePoint(0, -ts.height) withAttributes:attrs];
                    CGContextRestoreGState(cg);
                }
            } else {
                [shape.text drawAtPoint:p withAttributes:attrs];
            }
            break;
        }
        case FastyToolHighlight: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            NSColor *hl = [(shape.color ?: NSColor.systemYellowColor) colorWithAlphaComponent:MAX(0.25, shape.highlightAlpha)];
            [hl setFill];
            NSRectFillUsingOperation(r, NSCompositingOperationSourceAtop);
            break;
        }
        case FastyToolMosaic: {
            [self drawMosaicBrush:shape divisor:s];
            break;
        }
        case FastyToolBlur: {
            [self drawMosaicBrush:shape divisor:s];
            break;
        }
        case FastyToolEraser: {
            [self drawEraserBrush:shape divisor:s];
            break;
        }
        case FastyToolStep: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            NSColor *fill = shape.color ?: NSColor.systemRedColor;
            [fill setFill];
            [[NSBezierPath bezierPathWithOvalInRect:r] fill];
            NSString *label = [NSString stringWithFormat:@"%ld", (long)MAX(1, shape.stepNumber)];
            CGFloat fontSize = MAX(10.0, MIN(r.size.width, r.size.height) * 0.55);
            NSDictionary *attrs = @{
                NSFontAttributeName: [NSFont boldSystemFontOfSize:fontSize],
                NSForegroundColorAttributeName: NSColor.whiteColor,
            };
            NSSize ts = [label sizeWithAttributes:attrs];
            NSPoint tp = NSMakePoint(NSMidX(r) - ts.width / 2.0, NSMidY(r) - ts.height / 2.0);
            if (_exportCTMFlipped) {
                CGContextRef cg = [[NSGraphicsContext currentContext] CGContext];
                if (cg) {
                    CGContextSaveGState(cg);
                    CGContextTranslateCTM(cg, tp.x, tp.y);
                    CGContextScaleCTM(cg, 1.0, -1.0);
                    [label drawAtPoint:NSMakePoint(0, -ts.height) withAttributes:attrs];
                    CGContextRestoreGState(cg);
                }
            } else {
                [label drawAtPoint:tp withAttributes:attrs];
            }
            break;
        }
        default:
            break;
    }
}

/// 微信风格马赛克：沿笔刷路径戳像素块（不是整框灰块）
- (void)drawMosaicBrush:(FastyShape *)shape divisor:(CGFloat)s {
    NSArray *pts = shape.points;
    // 兼容旧矩形马赛克
    if (pts.count < 1) {
        [self drawMosaicRect:shape divisor:s];
        return;
    }
    // 块大小约 8~12 逻辑点（微信偏大块）
    CGFloat blockLogical = MAX(8.0, MIN(14.0, 6.0 + shape.lineWidth));
    CGFloat blockImg = blockLogical * self.sf;
    CGFloat brushImg = MAX(blockImg * 1.2, shape.lineWidth * 4.0 * self.sf);
    NSMutableSet<NSString *> *stamped = [NSMutableSet new];
    for (NSValue *val in pts) {
        NSPoint ip = val.pointValue;
        // 在笔刷半径内铺方格
        CGFloat minX = ip.x - brushImg, maxX = ip.x + brushImg;
        CGFloat minY = ip.y - brushImg, maxY = ip.y + brushImg;
        for (CGFloat y = floor(minY / blockImg) * blockImg; y < maxY; y += blockImg) {
            for (CGFloat x = floor(minX / blockImg) * blockImg; x < maxX; x += blockImg) {
                CGFloat cx = x + blockImg * 0.5, cy = y + blockImg * 0.5;
                if (hypot(cx - ip.x, cy - ip.y) > brushImg)
                    continue;
                NSString *key = [NSString stringWithFormat:@"%d:%d", (int)(x / blockImg), (int)(y / blockImg)];
                if ([stamped containsObject:key])
                    continue;
                [stamped addObject:key];
                NSColor *c = [self sampleColorAtImageX:cx imageY:cy];
                if (!c)
                    c = [NSColor colorWithCalibratedWhite:0.5 alpha:1];
                [c setFill];
                NSRect cell = NSMakeRect(x / s, y / s, blockImg / s, blockImg / s);
                // 略内缩，做出微信那种格子缝感
                NSRectFill(NSInsetRect(cell, 0.3 / s, 0.3 / s));
            }
        }
    }
}

/// 旧矩形马赛克回退
- (void)drawMosaicRect:(FastyShape *)shape divisor:(CGFloat)s {
    CGFloat blockImg = MAX(8.0, 12.0 * self.sf);
    CGFloat imgX0 = shape.rect.origin.x, imgY0 = shape.rect.origin.y;
    CGFloat imgW = shape.rect.size.width, imgH = shape.rect.size.height;
    for (CGFloat iy = 0; iy < imgH; iy += blockImg) {
        for (CGFloat ix = 0; ix < imgW; ix += blockImg) {
            CGFloat cw = MIN(blockImg, imgW - ix), ch = MIN(blockImg, imgH - iy);
            NSColor *c = [self sampleColorAtImageX:imgX0 + ix + cw * 0.5 imageY:imgY0 + iy + ch * 0.5];
            if (!c) c = [NSColor colorWithCalibratedWhite:0.45 alpha:1];
            [c setFill];
            NSRectFill(NSMakeRect((imgX0 + ix) / s, (imgY0 + iy) / s, cw / s, ch / s));
        }
    }
}

/// 橡皮笔刷：沿路径把冻结原图贴回去，擦到哪标注消失
- (void)drawEraserBrush:(FastyShape *)shape divisor:(CGFloat)s {
    if (shape.points.count < 1)
        return;
    CGImageRef full = [_image CGImageForProposedRect:NULL context:nil hints:nil];
    if (!full)
        return;
    CGFloat brushImg = MAX(16.0, shape.lineWidth * 5.0 * self.sf);
    CGContextRef ctx = [[NSGraphicsContext currentContext] CGContext];
    if (!ctx)
        return;
    size_t iw = CGImageGetWidth(full), ih = CGImageGetHeight(full);
    for (NSValue *val in shape.points) {
        NSPoint ip = val.pointValue;
        CGFloat x0 = MAX(0, ip.x - brushImg);
        CGFloat y0 = MAX(0, ip.y - brushImg);
        CGFloat w = MIN((CGFloat)iw - x0, brushImg * 2);
        CGFloat h = MIN((CGFloat)ih - y0, brushImg * 2);
        if (w < 1 || h < 1)
            continue;
        CGImageRef piece = CGImageCreateWithImageInRect(full, CGRectMake(x0, y0, w, h));
        if (!piece)
            continue;
        NSRect dst = NSMakeRect(x0 / s, y0 / s, w / s, h / s);
        // 圆形笔刷裁剪
        CGContextSaveGState(ctx);
        NSBezierPath *clip = [NSBezierPath bezierPathWithOvalInRect:dst];
        [clip addClip];
        // flipped 上下文中 CGImage 需再翻一次才能正向
        CGContextTranslateCTM(ctx, dst.origin.x, dst.origin.y + dst.size.height);
        CGContextScaleCTM(ctx, 1, -1);
        CGContextDrawImage(ctx, CGRectMake(0, 0, dst.size.width, dst.size.height), piece);
        CGContextRestoreGState(ctx);
        CGImageRelease(piece);
    }
}

/// 从冻结图采样一点颜色（image 坐标为顶左物理像素）
- (NSColor *)sampleColorAtImageX:(CGFloat)ix imageY:(CGFloat)iy {
    CGImageRef full = [_image CGImageForProposedRect:NULL context:nil hints:nil];
    if (!full)
        return nil;
    size_t w = CGImageGetWidth(full), h = CGImageGetHeight(full);
    int px = (int)llround(MAX(0, MIN((CGFloat)w - 1, ix)));
    int py = (int)llround(MAX(0, MIN((CGFloat)h - 1, iy)));
    CGImageRef one = CGImageCreateWithImageInRect(full, CGRectMake(px, py, 1, 1));
    if (!one)
        return nil;
    uint8_t pixel[4] = {0, 0, 0, 0};
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(pixel, 1, 1, 8, 4, space,
                                             (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx) {
        CGImageRelease(one);
        return nil;
    }
    CGContextDrawImage(ctx, CGRectMake(0, 0, 1, 1), one);
    CGContextRelease(ctx);
    CGImageRelease(one);
    return [NSColor colorWithCalibratedRed:pixel[0] / 255.0
                                     green:pixel[1] / 255.0
                                      blue:pixel[2] / 255.0
                                     alpha:1.0];
}

// ───────────────────────── 导出 / 复制 / 保存 / 钉住 ─────────────────────────
- (CGImageRef)exportImage {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    if (!space)
        space = CGColorSpaceCreateDeviceRGB();
    size_t bpr = (size_t)_pixelW * 4;
    void *data = calloc((size_t)_pixelH, bpr);
    CGContextRef ctx = CGBitmapContextCreate(data, (size_t)_pixelW, (size_t)_pixelH, 8, bpr, space,
                                             (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx) {
        free(data);
        return nil;
    }

    // 1) 底图 CG 直绘（禁止 ScaleCTM，否则整图颠倒）
    if (_image) {
        CGImageRef img = [_image CGImageForProposedRect:NULL context:nil hints:nil];
        if (img)
            CGContextDrawImage(ctx, CGRectMake(0, 0, _pixelW, _pixelH), img);
    }

    // 2) 标注：形状是顶左物理像素。纯 Bitmap 上 flipped:YES 不可靠，会导致标注画到
    //    选区外从而钉图后「全部消失」。改为显式 Y 翻转 CTM，与底图对齐。
    CGContextSaveGState(ctx);
    CGContextTranslateCTM(ctx, 0, _pixelH);
    CGContextScaleCTM(ctx, 1.0, -1.0);
    _exportCTMFlipped = YES;
    {
        NSGraphicsContext *nsctx = [NSGraphicsContext graphicsContextWithCGContext:ctx flipped:NO];
        [NSGraphicsContext saveGraphicsState];
        [NSGraphicsContext setCurrentContext:nsctx];
        for (FastyShape *shape in self.shapes)
            [self drawShape:shape divisor:1.0];
        if (_pending)
            [self drawShape:_pending divisor:1.0];
        [NSGraphicsContext restoreGraphicsState];
    }
    _exportCTMFlipped = NO;
    CGContextRestoreGState(ctx);

    CGImageRef composite = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    free(data);
    if (!composite)
        return nil;

    CGRect crop = CGRectMake(floor(_sel.origin.x), floor(_sel.origin.y),
                             ceil(_sel.size.width), ceil(_sel.size.height));
    crop.origin.x = MAX(0, crop.origin.x);
    crop.origin.y = MAX(0, crop.origin.y);
    crop.size.width = MIN(crop.size.width, _pixelW - crop.origin.x);
    crop.size.height = MIN(crop.size.height, _pixelH - crop.origin.y);
    CGImageRef out = CGImageCreateWithImageInRect(composite, crop);
    CGImageRelease(composite);
    return out;
}

- (NSData *)pngData {
    CGImageRef image = [self exportImage];
    if (!image)
        return nil;
    NSMutableData *data = [NSMutableData new];
    CGImageDestinationRef dest = CGImageDestinationCreateWithData(
        (__bridge CFMutableDataRef)data, CFSTR("public.png"), 1, NULL);
    if (dest) {
        CGImageDestinationAddImage(dest, image, NULL);
        CGImageDestinationFinalize(dest);
        CFRelease(dest);
    }
    CGImageRelease(image);
    return data;
}

- (void)copyImage {
    NSData *png = [self pngData];
    if (!png)
        return;
    NSPasteboard *pb = [NSPasteboard generalPasteboard];
    [pb clearContents];
    [pb setData:png forType:NSPasteboardTypePNG];
    // 复制成功后退出截图（对齐常见截图工具）
    [self closeView];
}

- (void)saveImage {
    NSData *png = [self pngData];
    if (!png)
        return;
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.allowedContentTypes = @[UTTypePNG];
    panel.canCreateDirectories = YES;
    panel.nameFieldStringValue = [NSString stringWithFormat:@"截图 %@.png",
                                  [NSDateFormatter localizedStringFromDate:NSDate.date
                                                                 dateStyle:NSDateFormatterShortStyle
                                                                 timeStyle:NSDateFormatterMediumStyle]];
    // 全屏覆盖层上 beginSheet/beginWithCompletionHandler 经常不显示；用应用级模态面板
    NSModalResponse result = [panel runModal];
    if (result == NSModalResponseOK && panel.URL) {
        BOOL ok = [png writeToURL:panel.URL atomically:YES];
        NSLog(@"FastyOverlay: save %@ -> %@", panel.URL.path, ok ? @"ok" : @"FAIL");
    }
}

// 快速保存到 ~/.fasty/screenshots，不弹面板（Snipaste Quick Save）
- (void)quickSave {
    NSData *png = [self pngData];
    if (!png)
        return;
    NSString *dir = [NSHomeDirectory() stringByAppendingPathComponent:@".fasty/screenshots"];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir
                              withIntermediateDirectories:YES
                                               attributes:nil
                                                    error:nil];
    NSString *path = [dir stringByAppendingPathComponent:
                              [NSString stringWithFormat:@"screenshot_%@.png", NSUUID.UUID.UUIDString]];
    [png writeToFile:path atomically:YES];
}

- (void)pinImage {
    NSData *png = [self pngData];
    if (!png)
        return;
    // 写入临时文件，回调 Rust 侧钉住；附带选区屏幕坐标以便原地钉图
    NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:@"fasty-pin"];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    NSString *path = [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"pin-%@.png", NSUUID.UUID.UUIDString]];
    if (![png writeToFile:path atomically:YES])
        return;
    // 选区 → 屏幕坐标（AppKit 左下原点），钉图窗口 1:1 盖住原选区
    CGRect selV = [self selectionViewRect];
    NSRect inWindow = [self convertRect:NSRectFromCGRect(selV) toView:nil];
    NSRect onScreen = [self.window convertRectToScreen:inWindow];
    if (onScreen.size.width < 1 || onScreen.size.height < 1) {
        // 兜底：用像素 / sf 推算相对窗口的逻辑尺寸
        onScreen = NSMakeRect(self.window.frame.origin.x + selV.origin.x,
                              self.window.frame.origin.y + self.window.frame.size.height - selV.origin.y - selV.size.height,
                              selV.size.width, selV.size.height);
    }
    NSDictionary *payload = @{
        @"path": path,
        @"anchor": @{
            @"x": @(onScreen.origin.x),
            @"y": @(onScreen.origin.y),
            @"width": @(onScreen.size.width),
            @"height": @(onScreen.size.height),
            @"screen": @YES,
        },
    };
    NSData *json = [NSJSONSerialization dataWithJSONObject:payload options:0 error:nil];
    NSString *jsonStr = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : path;
    if (self.callback)
        self.callback(2, jsonStr.UTF8String);
    [self closeView];
}

- (void)closeView {
    if (_closed)
        return;
    _closed = YES;
    NSLog(@"FastyOverlay: editor closeView");
    if (self.callback)
        self.callback(0, NULL);
    FastyOverlayDismissPanel((FastyCaptureOverlayPanel *)self.window);
}

@end