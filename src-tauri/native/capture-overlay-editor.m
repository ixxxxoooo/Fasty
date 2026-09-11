// @author ixxxxoooo
// 原生截图覆盖层 — 阶段二：原位编辑标注视图（Snipaste 风格）
// 选区内容 1:1 冻结显示，悬浮工具栏下方，标注直接绘制在选区内。
#import "capture-overlay.h"
#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

static const CGFloat kEditorToolbarH = 52.0;
static NSColor *kEditorBgColor(void) {
    return [NSColor colorWithCalibratedWhite:0.0 alpha:0.25];
}

// 工具栏按钮（SF Symbol 图标）
static NSButton *makeEditorButton(NSString *symbol, NSString *tooltip, SEL action, id target) {
    NSButton *button = [NSButton new];
    button.bezelStyle = NSBezelStyleTexturedRounded;
    button.bordered = NO;
    button.image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:tooltip];
    button.imagePosition = NSImageOnly;
    button.toolTip = tooltip;
    button.target = target;
    button.action = action;
    button.translatesAutoresizingMaskIntoConstraints = NO;
    [button.widthAnchor constraintEqualToConstant:26].active = YES;
    [button.heightAnchor constraintEqualToConstant:26].active = YES;
    return button;
}

@implementation FastyScreenshotEditorView {
    NSImage *_image;
    NSInteger _pixelW;
    NSInteger _pixelH;
    NSRect _imageRect; // 图片在视图中的逻辑矩形（顶左原点，flipped 视图）
    NSTrackingArea *_tracking;
    BOOL _dragging;
    NSPoint _startPoint; // 物理像素
    NSPoint _currentPoint;
    FastyShape *_pending;
    NSMutableArray<NSValue *> *_penPoints;
    NSTextField *_textField;
    NSStackView *_toolbar;
    BOOL _closed;
}

- (BOOL)isFlipped { return YES; }
- (BOOL)acceptsFirstResponder { return YES; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)viewDidMoveToWindow { [self.window makeFirstResponder:self]; }
- (CGFloat)sf { return self.scale > 0 ? self.scale : 2.0; }

- (instancetype)initWithRegion:(NSRect)region image:(void *)cgImage
                       originX:(int)ox originY:(int)oy scale:(double)sf
                      callback:(FastyOverlayCallback)cb {
    CGImageRef full = (CGImageRef)cgImage;
    CGImageRef cropped = CGImageCreateWithImageInRect(full, region);
    if (!cropped)
        return nil;
    _pixelW = CGImageGetWidth(cropped);
    _pixelH = CGImageGetHeight(cropped);
    _image = [[NSImage alloc] initWithCGImage:cropped size:NSMakeSize(_pixelW, _pixelH)];
    CGImageRelease(cropped);
    self = [super initWithFrame:NSMakeRect(0, 0, _pixelW / sf, _pixelH / sf + kEditorToolbarH)];
    if (self) {
        self.scale = sf;
        self.tool = FastyToolRect;
        self.color = NSColor.redColor;
        self.lineWidth = 3.0;
        self.shapes = [NSMutableArray new];
        self.undoStack = [NSMutableArray new];
        self.redoStack = [NSMutableArray new];
        self.callback = cb;
        _imageRect = NSMakeRect(0, 0, _pixelW / sf, _pixelH / sf);
        _penPoints = [NSMutableArray new];
        [self buildToolbar];
    }
    return self;
}

- (void)buildToolbar {
    _toolbar = [NSStackView new];
    _toolbar.orientation = NSUserInterfaceLayoutOrientationHorizontal;
    _toolbar.spacing = 4;
    _toolbar.alignment = NSLayoutAttributeCenterY;
    _toolbar.translatesAutoresizingMaskIntoConstraints = NO;
    _toolbar.wantsLayer = YES;
    _toolbar.layer.backgroundColor = [NSColor colorWithCalibratedWhite:0.12 alpha:0.92].CGColor;
    _toolbar.layer.cornerRadius = 10;
    _toolbar.layer.borderWidth = 1;
    _toolbar.layer.borderColor = [NSColor colorWithCalibratedWhite:1.0 alpha:0.15].CGColor;
    [self addSubview:_toolbar];

    NSArray<NSArray *> *tools = @[
        @[@"rectangle", @"Rectangle (R)", @(FastyToolRect)],
        @[@"circle", @"Ellipse (O)", @(FastyToolCircle)],
        @[@"arrow.up.right", @"Arrow (A)", @(FastyToolArrow)],
        @[@"line.diagonal", @"Line (L)", @(FastyToolLine)],
        @[@"scribble", @"Pen (P)", @(FastyToolPen)],
        @[@"textformat", @"Text (T)", @(FastyToolText)],
        @[@"highlighter", @"Highlight (H)", @(FastyToolHighlight)],
        @[@"square.grid.3x3.fill", @"Mosaic (M)", @(FastyToolMosaic)],
    ];
    for (NSArray *item in tools) {
        NSButton *b = makeEditorButton(item[0], item[1], @selector(selectTool:), self);
        b.tag = [item[2] integerValue];
        [_toolbar addArrangedSubview:b];
    }
    [_toolbar addArrangedSubview:[self separator]];

    // 撤销 / 重做 / 清空
    NSButton *undo = makeEditorButton(@"arrow.uturn.backward", @"Undo (Cmd+Z)", @selector(undo), self);
    NSButton *redo = makeEditorButton(@"arrow.uturn.forward", @"Redo (Cmd+Shift+Z)", @selector(redo), self);
    NSButton *clear = makeEditorButton(@"trash", @"Clear all", @selector(clearAll), self);
    [_toolbar addArrangedSubview:undo];
    [_toolbar addArrangedSubview:redo];
    [_toolbar addArrangedSubview:clear];

    // 颜色（用 tag 索引到固定色板，避免对象关联的脆弱写法）
    [_toolbar addArrangedSubview:[self separator]];
    NSArray<NSColor *> *palette = @[
        NSColor.redColor, NSColor.orangeColor, NSColor.yellowColor,
        NSColor.systemGreenColor, NSColor.systemBlueColor, NSColor.systemPurpleColor,
        NSColor.whiteColor, NSColor.blackColor,
    ];
    NSInteger swatchIndex = 1000;
    for (NSColor *color in palette) {
        NSButton *swatch = makeEditorButton(nil, @"Color", @selector(selectColor:), self);
        swatch.tag = swatchIndex++;
        swatch.bordered = NO;
        swatch.wantsLayer = YES;
        swatch.layer.cornerRadius = 8;
        swatch.layer.backgroundColor = color.CGColor;
        [swatch.widthAnchor constraintEqualToConstant:16].active = YES;
        [swatch.heightAnchor constraintEqualToConstant:16].active = YES;
        [_toolbar addArrangedSubview:swatch];
    }

    // 线宽
    [_toolbar addArrangedSubview:[self separator]];
    NSButton *thin = makeEditorButton(@"circle", @"Thin", @selector(selectLineWidth:), self);
    thin.tag = 2;
    NSButton *med = makeEditorButton(@"circle.inset.filled", @"Medium", @selector(selectLineWidth:), self);
    med.tag = 4;
    NSButton *thick = makeEditorButton(@"largecircle.fill.circle", @"Thick", @selector(selectLineWidth:), self);
    thick.tag = 8;
    [_toolbar addArrangedSubview:thin];
    [_toolbar addArrangedSubview:med];
    [_toolbar addArrangedSubview:thick];

    [_toolbar addArrangedSubview:[self separator]];

    // 输出操作
    NSButton *copy = makeEditorButton(@"doc.on.doc", @"Copy (Cmd+C)", @selector(copyImage), self);
    NSButton *save = makeEditorButton(@"square.and.arrow.down", @"Save (Cmd+S)", @selector(saveImage), self);
    NSButton *pin = makeEditorButton(@"pin", @"Pin to desktop", @selector(pinImage), self);
    NSButton *close = makeEditorButton(@"xmark", @"Close (Esc)", @selector(closeView), self);
    [_toolbar addArrangedSubview:copy];
    [_toolbar addArrangedSubview:save];
    [_toolbar addArrangedSubview:pin];
    [_toolbar addArrangedSubview:close];

    [NSLayoutConstraint activateConstraints:@[
        [_toolbar.leadingAnchor constraintEqualToAnchor:self.leadingAnchor constant:8],
        [_toolbar.trailingAnchor constraintLessThanOrEqualToAnchor:self.trailingAnchor constant:-8],
        [_toolbar.topAnchor constraintEqualToAnchor:self.topAnchor constant:_imageRect.size.height + 6],
    ]];
    [self setToolbarHighlighted];
}

- (NSView *)separator {
    NSView *sep = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 1, 22)];
    sep.wantsLayer = YES;
    sep.layer.backgroundColor = [NSColor colorWithCalibratedWhite:1.0 alpha:0.2].CGColor;
    return sep;
}

- (void)selectTool:(NSButton *)sender {
    self.tool = sender.tag;
    [self setToolbarHighlighted];
}
- (void)selectColor:(NSButton *)sender {
    static NSArray<NSColor *> *palette = nil;
    if (!palette) {
        palette = @[
            NSColor.redColor, NSColor.orangeColor, NSColor.yellowColor,
            NSColor.systemGreenColor, NSColor.systemBlueColor, NSColor.systemPurpleColor,
            NSColor.whiteColor, NSColor.blackColor,
        ];
    }
    NSInteger index = sender.tag - 1000;
    if (index >= 0 && (NSUInteger)index < palette.count)
        self.color = palette[index];
}
- (void)selectLineWidth:(NSButton *)sender {
    self.lineWidth = sender.tag;
}
- (void)setToolbarHighlighted {
    for (NSView *view in _toolbar.arrangedSubviews) {
        if ([view isKindOfClass:NSButton.class]) {
            NSButton *button = (NSButton *)view;
            BOOL selected = button.tag == self.tool && button.action == @selector(selectTool:);
            button.contentTintColor = selected ? NSColor.systemBlueColor : NSColor.whiteColor;
        }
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

// 事件坐标 → 物理像素（相对选区图顶左）
- (NSPoint)imagePoint:(NSEvent *)event {
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    return NSMakePoint(p.x * self.sf, p.y * self.sf);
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
- (void)beginTextAt:(NSEvent *)event {
    if (_textField) {
        [_textField removeFromSuperview];
        _textField = nil;
    }
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _textField = [[NSTextField alloc] initWithFrame:NSMakeRect(p.x - 40, p.y, 220, 24)];
    _textField.delegate = self;
    _textField.font = [NSFont systemFontOfSize:16];
    _textField.textColor = self.color;
    _textField.bezeled = NO;
    _textField.drawsBackground = NO;
    _textField.placeholderString = @"";
    [self addSubview:_textField];
    [self.window makeFirstResponder:_textField];
}

- (BOOL)control:(NSControl *)control textShouldEndEditing:(NSText *)fieldEditor {
    return YES;
}

- (void)controlTextDidEndEditing:(NSNotification *)notification {
    NSString *text = _textField.stringValue;
    if (text.length) {
        NSPoint origin = NSMakePoint(_textField.frame.origin.x * self.sf + 1,
                                     (_textField.frame.origin.y) * self.sf);
        FastyShape *shape = [FastyShape new];
        shape.kind = FastyToolText;
        shape.color = self.color;
        shape.lineWidth = 1.0;
        shape.rect = NSMakeRect(origin.x, origin.y, 200 * self.sf, 24 * self.sf);
        shape.text = text;
        [self.shapes addObject:shape];
        [self pushUndo];
        self.needsDisplay = YES;
    }
    [_textField removeFromSuperview];
    _textField = nil;
    [self.window makeFirstResponder:self];
}

// ───────────────────────── 鼠标事件 ─────────────────────────
- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    [self.window makeFirstResponder:self];
    if (self.tool == FastyToolText) {
        [self beginTextAt:event];
        return;
    }
    _dragging = YES;
    _startPoint = [self imagePoint:event];
    _currentPoint = _startPoint;
    _pending = [FastyShape new];
    _pending.kind = self.tool;
    _pending.color = self.color;
    _pending.lineWidth = self.lineWidth;
    _pending.filled = (self.tool == FastyToolRect || self.tool == FastyToolCircle);
    _pending.fillAlpha = 0.0;
    _pending.highlightAlpha = (self.tool == FastyToolHighlight) ? 0.35 : 0.0;
    _penPoints = [NSMutableArray arrayWithObject:[NSValue valueWithPoint:_startPoint]];
    self.needsDisplay = YES;
}

- (void)mouseDragged:(NSEvent *)event {
    if (!_dragging)
        return;
    _currentPoint = [self imagePoint:event];
    if (self.tool == FastyToolPen)
        [_penPoints addObject:[NSValue valueWithPoint:_currentPoint]];
    self.needsDisplay = YES;
}

- (NSRect)normalizedRectFrom:(NSPoint)a to:(NSPoint)b {
    CGFloat x = MIN(a.x, b.x), y = MIN(a.y, b.y);
    return NSMakeRect(x, y, fabs(b.x - a.x), fabs(b.y - a.y));
}

- (void)mouseUp:(NSEvent *)event {
    if (!_dragging)
        return;
    _dragging = NO;
    _currentPoint = [self imagePoint:event];
    if (self.tool == FastyToolPen) {
        _pending.points = _penPoints;
    } else {
        _pending.rect = [self normalizedRectFrom:_startPoint to:_currentPoint];
    }
    if (_pending.rect.size.width < 2 && _pending.rect.size.height < 2
        && self.tool != FastyToolPen) {
        _pending = nil;
        self.needsDisplay = YES;
        return;
    }
    [self.shapes addObject:_pending];
    [self pushUndo];
    _pending = nil;
    self.needsDisplay = YES;
}

// ───────────────────────── 键盘快捷键 ─────────────────────────
- (void)keyDown:(NSEvent *)event {
    BOOL cmd = (event.modifierFlags & NSEventModifierFlagCommand) != 0;
    if (event.keyCode == 53) { // Esc
        [self closeView];
        return;
    }
    if (cmd) {
        NSString *chars = event.charactersIgnoringModifiers.lowercaseString;
        if ([chars isEqualToString:@"z"]) {
            if (event.modifierFlags & NSEventModifierFlagShift)
                [self redo];
            else
                [self undo];
            return;
        }
        if ([chars isEqualToString:@"c"]) {
            [self copyImage];
            return;
        }
        if ([chars isEqualToString:@"s"]) {
            [self saveImage];
            return;
        }
    }
    [super keyDown:event];
}

// ───────────────────────── 绘制 ─────────────────────────
- (void)drawRect:(NSRect)dirtyRect {
    NSRect bounds = self.bounds;
    // 选区外暗化
    [kEditorBgColor() setFill];
    NSRectFill(bounds);
    // 冻结选区图（1:1 物理像素 → 逻辑点）
    if (_image)
        [_image drawInRect:_imageRect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1.0];
    for (FastyShape *shape in self.shapes)
        [self drawShape:shape];
    if (_pending)
        [self drawShape:_pending];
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
                [shape.color setFill];
                NSRectFillUsingOperation(r, NSCompositingOperationSourceAtop);
            }
            break;
        }
        case FastyToolCircle: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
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
            NSPoint p = NSMakePoint(shape.rect.origin.x / s, shape.rect.origin.y / s);
            NSDictionary *attrs = @{
                NSFontAttributeName: [NSFont systemFontOfSize:16 * (self.sf / s)],
                NSForegroundColorAttributeName: shape.color,
            };
            [shape.text drawAtPoint:p withAttributes:attrs];
            break;
        }
        case FastyToolHighlight: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            [shape.color setFill];
            NSColor *hl = [NSColor.systemYellowColor colorWithAlphaComponent:shape.highlightAlpha];
            [hl setFill];
            NSRectFillUsingOperation(r, NSCompositingOperationSourceAtop);
            break;
        }
        case FastyToolMosaic: {
            NSRect r = NSMakeRect(shape.rect.origin.x / s, shape.rect.origin.y / s,
                                  shape.rect.size.width / s, shape.rect.size.height / s);
            CGFloat block = 8.0 / s;
            NSColor *mosaic = [NSColor colorWithCalibratedWhite:0.55 alpha:0.85];
            [mosaic setFill];
            for (CGFloat y = r.origin.y; y < CGRectGetMaxY(r); y += block) {
                for (CGFloat x = r.origin.x; x < CGRectGetMaxX(r); x += block) {
                    NSRect cell = NSMakeRect(x, y, MIN(block, CGRectGetMaxX(r) - x), MIN(block, CGRectGetMaxY(r) - y));
                    NSRectFillUsingOperation(cell, NSCompositingOperationSourceAtop);
                }
            }
            break;
        }
        default:
            break;
    }
}

// ───────────────────────── 导出 / 复制 / 保存 / 钉住 ─────────────────────────
- (CGImageRef)exportImage {
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    size_t bpr = _pixelW * 4;
    void *data = calloc(_pixelH, bpr);
    CGContextRef ctx = CGBitmapContextCreate(data, _pixelW, _pixelH, 8, bpr, space,
                                             (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGColorSpaceRelease(space);
    if (!ctx) {
        free(data);
        return nil;
    }
    // 画选区原图（CG 坐标 y 轴向上，需翻转）
    CGContextSaveGState(ctx);
    CGContextTranslateCTM(ctx, 0, _pixelH);
    CGContextScaleCTM(ctx, 1, -1);
    if (_image) {
        CGImageRef img = [_image CGImageForProposedRect:NULL context:nil hints:nil];
        CGContextDrawImage(ctx, CGRectMake(0, 0, _pixelW, _pixelH), img);
    }
    CGContextRestoreGState(ctx);
    // 画标注（导出位图为物理像素，坐标直接用 1:1，无需除 sf）
    CGContextSaveGState(ctx);
    CGContextTranslateCTM(ctx, 0, _pixelH);
    CGContextScaleCTM(ctx, 1, -1);
    NSGraphicsContext *nsctx = [NSGraphicsContext graphicsContextWithCGContext:ctx flipped:YES];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:nsctx];
    for (FastyShape *shape in self.shapes)
        [self drawShape:shape divisor:1.0];
    [NSGraphicsContext restoreGraphicsState];
    CGContextRestoreGState(ctx);
    CGImageRef out = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    free(data);
    return out;
}

- (NSData *)pngData {
    CGImageRef image = [self exportImage];
    if (!image)
        return nil;
    NSMutableData *data = [NSMutableData new];
    CGImageDestinationRef dest = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)data,
                                                                  (__bridge CFStringRef)UTTypePNG.identifier,
                                                                  1, NULL);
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
}

- (void)saveImage {
    NSData *png = [self pngData];
    if (!png)
        return;
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.allowedContentTypes = @[UTTypePNG];
    panel.nameFieldStringValue = [NSString stringWithFormat:@"Screenshot %@.png",
                                  [NSDateFormatter localizedStringFromDate:NSDate.date
                                                                 dateStyle:NSDateFormatterShortStyle
                                                                 timeStyle:NSDateFormatterShortStyle]];
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result == NSModalResponseOK && panel.URL)
            [png writeToURL:panel.URL atomically:YES];
    }];
}

- (void)pinImage {
    NSData *png = [self pngData];
    if (!png)
        return;
    // 写入临时文件，回调 Rust 侧钉住（或原生钉图）
    NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:@"fasty-pin"];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    NSString *path = [dir stringByAppendingPathComponent:[NSString stringWithFormat:@"pin-%@.png", NSUUID.UUID.UUIDString]];
    if ([png writeToFile:path atomically:YES] && self.callback)
        self.callback(2, path.UTF8String);
    [self closeView];
}

- (void)closeView {
    if (_closed)
        return;
    _closed = YES;
    if (self.callback)
        self.callback(0, NULL);
    [self.window close];
}

@end