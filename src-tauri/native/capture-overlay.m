// @author ixxxxoooo
// 原生截图覆盖层 — 阶段一：冻结画面框选（Snipaste 风格）
// 全程 AppKit 主线程，不经过 WebView/IPC，零延迟交互。
#import "capture-overlay.h"
#import <ImageIO/ImageIO.h>

static const CGFloat kHandleSize = 7.0;
static const CGFloat kSnapThreshold = 8.0; // 物理像素
static NSColor *kSelColor(void) {
    return [NSColor colorWithCalibratedRed:0.30 green:0.76 blue:1.0 alpha:1.0];
}

@implementation FastyCaptureOverlayPanel
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@implementation FastyShape
@end

typedef NS_ENUM(NSInteger, FastyDragMode) {
    FastyDragNone = 0,
    FastyDragCreate,
    FastyDragMove,
    FastyDragResize,
};

@implementation FastyCaptureOverlayView {
    NSImage *_image;
    unsigned char *_pixels;
    NSInteger _pixelW;
    NSInteger _pixelH;
    NSTrackingArea *_tracking;
    BOOL _hasSelection;
    CGRect _sel; // 物理像素，top-left 原点
    CGRect _selStart;
    NSPoint _lastPoint;
    FastyDragMode _dragMode;
    NSInteger _resizeHandle;
    NSPoint _cursor;
    BOOL _cursorInside;
    BOOL _isWindowMode;
    BOOL _finished;
}

- (BOOL)isFlipped { return YES; }
- (BOOL)acceptsFirstResponder { return YES; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)viewDidMoveToWindow { [self.window makeFirstResponder:self]; }

- (void)setupWithImage:(CGImageRef)image {
    _pixelW = CGImageGetWidth(image);
    _pixelH = CGImageGetHeight(image);
    _image = [[NSImage alloc] initWithCGImage:image size:NSMakeSize(_pixelW, _pixelH)];
    // 保留 RGBA 像素供放大镜读色
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    size_t bpr = _pixelW * 4;
    _pixels = malloc(bpr * _pixelH);
    CGContextRef ctx = CGBitmapContextCreate(_pixels, _pixelW, _pixelH, 8, bpr, space,
                                             (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGContextDrawImage(ctx, CGRectMake(0, 0, _pixelW, _pixelH), image);
    CGContextRelease(ctx);
    CGColorSpaceRelease(space);
    _isWindowMode = [self.mode isEqualToString:@"window"];
}

- (void)dealloc {
    if (_pixels)
        free(_pixels);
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

- (CGFloat)sf { return self.scale > 0 ? self.scale : 2.0; }
- (NSPoint)viewToImage:(NSPoint)p { return NSMakePoint(p.x * self.sf, p.y * self.sf); }
- (CGRect)imageToView:(CGRect)r {
    return CGRectMake(r.origin.x / self.sf, r.origin.y / self.sf,
                      r.size.width / self.sf, r.size.height / self.sf);
}

- (NSColor *)pixelAtX:(NSInteger)x y:(NSInteger)y {
    if (!_pixels || x < 0 || y < 0 || x >= _pixelW || y >= _pixelH)
        return [NSColor colorWithCalibratedRed:0 green:0 blue:0 alpha:1];
    NSInteger i = (y * _pixelW + x) * 4;
    return [NSColor colorWithCalibratedRed:_pixels[i] / 255.0
                                     green:_pixels[i + 1] / 255.0
                                      blue:_pixels[i + 2] / 255.0
                                     alpha:1.0];
}

- (void)snapEdge:(CGFloat)edge to:(CGFloat *)target withDist:(CGFloat *)best flag:(NSUInteger)flag flags:(NSUInteger *)flags {
    CGFloat d = fabs(edge - *target);
    if (d < *best) {
        *best = d;
        *target = edge;
        *flags |= flag;
    }
}

- (NSUInteger)snapRect:(CGRect *)r {
    NSUInteger flags = 0;
    CGFloat left = r->origin.x, right = CGRectGetMaxX(*r);
    CGFloat top = r->origin.y, bottom = CGRectGetMaxY(*r);
    CGFloat bestL = kSnapThreshold, bestR = kSnapThreshold;
    CGFloat bestT = kSnapThreshold, bestB = kSnapThreshold;
    CGFloat targetL = left, targetR = right, targetT = top, targetB = bottom;
    [self snapEdge:0 to:&targetL withDist:&bestL flag:1 flags:&flags];
    [self snapEdge:(CGFloat)_pixelW to:&targetR withDist:&bestR flag:2 flags:&flags];
    [self snapEdge:0 to:&targetT withDist:&bestT flag:4 flags:&flags];
    [self snapEdge:(CGFloat)_pixelH to:&targetB withDist:&bestB flag:8 flags:&flags];
    for (NSDictionary *frame in self.frames) {
        CGFloat fx = [frame[@"x"] doubleValue], fy = [frame[@"y"] doubleValue];
        CGFloat fw = [frame[@"w"] doubleValue], fh = [frame[@"h"] doubleValue];
        [self snapEdge:fx to:&targetL withDist:&bestL flag:1 flags:&flags];
        [self snapEdge:(fx + fw) to:&targetR withDist:&bestR flag:2 flags:&flags];
        [self snapEdge:fy to:&targetT withDist:&bestT flag:4 flags:&flags];
        [self snapEdge:(fy + fh) to:&targetB withDist:&bestB flag:8 flags:&flags];
    }
    if (bestL < kSnapThreshold)
        left = targetL;
    if (bestR < kSnapThreshold)
        right = targetR;
    if (bestT < kSnapThreshold)
        top = targetT;
    if (bestB < kSnapThreshold)
        bottom = targetB;
    r->origin.x = left;
    r->origin.y = top;
    r->size.width = MAX(1, right - left);
    r->size.height = MAX(1, bottom - top);
    return flags;
}

- (NSInteger)handleAtPoint:(NSPoint)p {
    if (!_hasSelection)
        return -1;
    CGRect v = [self imageToView:_sel];
    CGFloat h = kHandleSize;
    CGFloat x0 = v.origin.x, y0 = v.origin.y, x1 = CGRectGetMaxX(v), y1 = CGRectGetMaxY(v);
    NSPoint pts[8] = {
        NSMakePoint(x0, y0), NSMakePoint((x0 + x1) / 2, y0), NSMakePoint(x1, y0),
        NSMakePoint(x1, (y0 + y1) / 2), NSMakePoint(x1, y1), NSMakePoint((x0 + x1) / 2, y1),
        NSMakePoint(x0, y1), NSMakePoint(x0, (y0 + y1) / 2),
    };
    for (NSInteger i = 0; i < 8; i++)
        if (fabs(p.x - pts[i].x) <= h / 2 + 2 && fabs(p.y - pts[i].y) <= h / 2 + 2)
            return i;
    return -1;
}

- (NSDictionary *)frameAtPoint:(NSPoint)p {
    if (!_isWindowMode)
        return nil;
    NSPoint img = [self viewToImage:p];
    for (NSDictionary *frame in self.frames) {
        CGRect fr = CGRectMake([frame[@"x"] doubleValue], [frame[@"y"] doubleValue],
                               [frame[@"w"] doubleValue], [frame[@"h"] doubleValue]);
        if (CGRectContainsPoint(fr, img))
            return frame;
    }
    return nil;
}

- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    [self.window makeFirstResponder:self];
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _lastPoint = p;
    _cursor = p;
    if (_isWindowMode) {
        NSDictionary *frame = [self frameAtPoint:p];
        if (frame) {
            _sel = CGRectMake([frame[@"x"] doubleValue], [frame[@"y"] doubleValue],
                              [frame[@"w"] doubleValue], [frame[@"h"] doubleValue]);
            _hasSelection = YES;
            [self enterEditMode];
            return;
        }
    }
    NSInteger handle = [self handleAtPoint:p];
    if (handle >= 0) {
        _dragMode = FastyDragResize;
        _resizeHandle = handle;
        _selStart = _sel;
        return;
    }
    NSPoint img = [self viewToImage:p];
    if (_hasSelection && CGRectContainsPoint([self imageToView:_sel], p)) {
        _dragMode = FastyDragMove;
        _selStart = _sel;
        return;
    }
    _dragMode = FastyDragCreate;
    _hasSelection = NO;
    _sel = CGRectMake(img.x, img.y, 0, 0);
}

- (void)resizeWithHandle:(NSInteger)handle imagePoint:(NSPoint)p {
    CGFloat x0 = _selStart.origin.x, y0 = _selStart.origin.y;
    CGFloat x1 = CGRectGetMaxX(_selStart), y1 = CGRectGetMaxY(_selStart);
    switch (handle) {
        case 0: x0 = p.x; y0 = p.y; break;
        case 1: y0 = p.y; break;
        case 2: x1 = p.x; y0 = p.y; break;
        case 3: x1 = p.x; break;
        case 4: x1 = p.x; y1 = p.y; break;
        case 5: y1 = p.y; break;
        case 6: x0 = p.x; y1 = p.y; break;
        case 7: x0 = p.x; break;
    }
    if (x1 < x0) {
        CGFloat t = x0; x0 = x1; x1 = t;
    }
    if (y1 < y0) {
        CGFloat t = y0; y0 = y1; y1 = t;
    }
    x0 = MAX(0, x0); y0 = MAX(0, y0);
    x1 = MIN(_pixelW, x1); y1 = MIN(_pixelH, y1);
    _sel = CGRectMake(x0, y0, MAX(0, x1 - x0), MAX(0, y1 - y0));
    _hasSelection = _sel.size.width >= 1 && _sel.size.height >= 1;
}

- (void)mouseDragged:(NSEvent *)event {
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _cursor = p;
    NSPoint img = [self viewToImage:p];
    CGFloat s = self.sf;
    switch (_dragMode) {
        case FastyDragCreate: {
            CGFloat x0 = MIN(_lastPoint.x * s, img.x), y0 = MIN(_lastPoint.y * s, img.y);
            CGFloat x1 = MAX(_lastPoint.x * s, img.x), y1 = MAX(_lastPoint.y * s, img.y);
            x0 = MAX(0, x0); y0 = MAX(0, y0);
            x1 = MIN(_pixelW, x1); y1 = MIN(_pixelH, y1);
            _sel = CGRectMake(x0, y0, MAX(0, x1 - x0), MAX(0, y1 - y0));
            _hasSelection = _sel.size.width >= 1 && _sel.size.height >= 1;
            break;
        }
        case FastyDragMove: {
            CGFloat dx = img.x - _lastPoint.x * s, dy = img.y - _lastPoint.y * s;
            _sel = CGRectMake(_selStart.origin.x + dx, _selStart.origin.y + dy,
                              _selStart.size.width, _selStart.size.height);
            break;
        }
        case FastyDragResize:
            [self resizeWithHandle:_resizeHandle imagePoint:img];
            break;
        default:
            break;
    }
    if (_dragMode == FastyDragMove || _dragMode == FastyDragResize) {
        CGRect snapped = _sel;
        [self snapRect:&snapped];
        _sel = snapped;
    }
    _lastPoint = p;
    self.needsDisplay = YES;
}

- (void)mouseUp:(NSEvent *)event {
    if (_dragMode == FastyDragCreate) {
        if (!_hasSelection || _sel.size.width < 3 || _sel.size.height < 3) {
            _hasSelection = NO;
            _dragMode = FastyDragNone;
            self.needsDisplay = YES;
            return;
        }
        // Snipaste 交互：松开鼠标即进入原位编辑
        _dragMode = FastyDragNone;
        [self enterEditMode];
        return;
    }
    _dragMode = FastyDragNone;
    self.needsDisplay = YES;
}

- (void)mouseMoved:(NSEvent *)event {
    _cursor = [self convertPoint:event.locationInWindow fromView:nil];
    _cursorInside = YES;
    self.needsDisplay = YES;
}

- (void)mouseExited:(NSEvent *)event {
    _cursorInside = NO;
    self.needsDisplay = YES;
}

- (void)rightMouseDown:(NSEvent *)event { [self cancel]; }
- (void)cancelOperation:(id)sender { [self cancel]; }

- (void)keyDown:(NSEvent *)event {
    CGFloat step = (event.modifierFlags & NSEventModifierFlagShift) ? 10.0 : 1.0;
    switch (event.keyCode) {
        case 53:
            [self cancel];
            return;
        case 123:
            [self nudge:-step y:0];
            return;
        case 124:
            [self nudge:step y:0];
            return;
        case 125:
            [self nudge:0 y:step];
            return;
        case 126:
            [self nudge:0 y:-step];
            return;
        default:
            break;
    }
    [super keyDown:event];
}

- (void)nudge:(CGFloat)dx y:(CGFloat)dy {
    if (!_hasSelection)
        return;
    _sel = CGRectMake(_sel.origin.x + dx, _sel.origin.y + dy, _sel.size.width, _sel.size.height);
    self.needsDisplay = YES;
}

- (void)cancel {
    if (_finished)
        return;
    _finished = YES;
    if (self.callback)
        self.callback(0, NULL);
    [self.window close];
}

// 进入阶段二：把选区交给编辑器视图，窗口缩放到选区 + 工具栏，并移动到选区原位
- (void)enterEditMode {
    if (_finished || !_hasSelection)
        return;
    _finished = YES;
    CGRect region = CGRectMake(floor(_sel.origin.x), floor(_sel.origin.y),
                               ceil(_sel.size.width), ceil(_sel.size.height));
    CGFloat sf = self.sf;
    // 选区物理像素 → 目标显示器 AppKit 逻辑点（屏幕坐标 bottom-left 原点）。
    // 编辑器为 flipped 视图（图片贴窗口顶部、工具栏位于图片下方），因此窗口
    // 底部边缘应落在「选区底边下方一个工具栏高度」处，图片才会精确原位。
    CGFloat selX = self.screenFrame.origin.x + region.origin.x / sf;
    CGFloat selBottomY = self.screenFrame.origin.y + self.screenFrame.size.height
                         - (region.origin.y + region.size.height) / sf;
    const CGFloat toolbarH = 52.0;
    NSSize contentSize = NSMakeSize(region.size.width / sf, region.size.height / sf + toolbarH);
    NSRect frame = NSMakeRect(selX, selBottomY - toolbarH, contentSize.width, contentSize.height);
    [self.window setFrame:frame display:NO animate:NO];
    FastyScreenshotEditorView *editor = [[FastyScreenshotEditorView alloc]
        initWithRegion:region image:self.cgImage originX:self.originX originY:self.originY
                 scale:sf callback:self.callback];
    editor.frame = NSMakeRect(0, 0, contentSize.width, contentSize.height);
    self.window.contentView = editor;
    [self.window makeFirstResponder:editor];
    [self.window orderFrontRegardless];
    if (self.callback)
        self.callback(1, NULL);
}

// ───────────────────────── 绘制（阶段一） ─────────────────────────
- (void)drawRect:(NSRect)dirtyRect {
    NSRect bounds = self.bounds;
    if (_image)
        [_image drawInRect:bounds fromRect:NSZeroRect operation:NSCompositingOperationSourceOver fraction:1.0];
    if (!_hasSelection) {
        [[NSColor colorWithCalibratedWhite:0.0 alpha:0.4] setFill];
        NSRectFill(bounds);
    } else {
        CGRect v = [self imageToView:_sel];
        [[NSColor colorWithCalibratedWhite:0.0 alpha:0.4] setFill];
        NSRectFill(NSMakeRect(0, 0, bounds.size.width, v.origin.y));
        NSRectFill(NSMakeRect(0, CGRectGetMaxY(v), bounds.size.width, bounds.size.height - CGRectGetMaxY(v)));
        NSRectFill(NSMakeRect(0, v.origin.y, v.origin.x, v.size.height));
        NSRectFill(NSMakeRect(CGRectGetMaxX(v), v.origin.y, bounds.size.width - CGRectGetMaxX(v), v.size.height));
        [kSelColor() setStroke];
        NSBezierPath *path = [NSBezierPath bezierPathWithRect:NSMakeRect(v.origin.x + 1, v.origin.y + 1, MAX(1, v.size.width - 2), MAX(1, v.size.height - 2))];
        path.lineWidth = 2;
        [path stroke];
        [self drawHandles:v];
        [self drawSizeLabel:v];
    }
    if (_isWindowMode) {
        for (NSDictionary *frame in self.frames) {
            CGRect fr = CGRectMake([frame[@"x"] doubleValue], [frame[@"y"] doubleValue],
                                   [frame[@"w"] doubleValue], [frame[@"h"] doubleValue]);
            CGRect v = [self imageToView:fr];
            BOOL hovered = _cursorInside && CGRectContainsPoint(v, _cursor);
            NSColor *color = hovered ? NSColor.whiteColor : [NSColor colorWithCalibratedWhite:1.0 alpha:0.35];
            [color setStroke];
            NSBezierPath *p = [NSBezierPath bezierPathWithRect:v];
            p.lineWidth = hovered ? 2 : 1;
            [p stroke];
        }
    }
    if (_cursorInside && _dragMode != FastyDragNone) {
        [[NSColor colorWithCalibratedWhite:1.0 alpha:0.6] setStroke];
        NSBezierPath *hLine = [NSBezierPath bezierPath];
        [hLine moveToPoint:NSMakePoint(0, _cursor.y + 0.5)];
        [hLine lineToPoint:NSMakePoint(bounds.size.width, _cursor.y + 0.5)];
        hLine.lineWidth = 1;
        [hLine stroke];
        NSBezierPath *vLine = [NSBezierPath bezierPath];
        [vLine moveToPoint:NSMakePoint(_cursor.x + 0.5, 0)];
        [vLine lineToPoint:NSMakePoint(_cursor.x + 0.5, bounds.size.height)];
        vLine.lineWidth = 1;
        [vLine stroke];
    }
    if (_cursorInside && _dragMode != FastyDragNone)
        [self drawMagnifier];
}

- (void)drawHandles:(CGRect)v {
    CGFloat h = kHandleSize;
    CGFloat x0 = v.origin.x, y0 = v.origin.y, x1 = CGRectGetMaxX(v), y1 = CGRectGetMaxY(v);
    NSPoint pts[8] = {
        NSMakePoint(x0, y0), NSMakePoint((x0 + x1) / 2, y0), NSMakePoint(x1, y0),
        NSMakePoint(x1, (y0 + y1) / 2), NSMakePoint(x1, y1), NSMakePoint((x0 + x1) / 2, y1),
        NSMakePoint(x0, y1), NSMakePoint(x0, (y0 + y1) / 2),
    };
    for (NSInteger i = 0; i < 8; i++) {
        NSRect r = NSMakeRect(pts[i].x - h / 2, pts[i].y - h / 2, h, h);
        [NSColor.whiteColor setFill];
        NSRectFill(r);
        [kSelColor() setStroke];
        NSBezierPath *path = [NSBezierPath bezierPathWithRect:r];
        path.lineWidth = 1;
        [path stroke];
    }
}

- (void)drawSizeLabel:(CGRect)v {
    NSString *label = [NSString stringWithFormat:@"%d × %d px", (int)llround(_sel.size.width), (int)llround(_sel.size.height)];
    NSDictionary *attrs = @{
        NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightSemibold],
        NSForegroundColorAttributeName: NSColor.whiteColor,
    };
    NSSize size = [label sizeWithAttributes:attrs];
    CGFloat x = v.origin.x;
    CGFloat y = v.origin.y - size.height - 6;
    if (y < 0)
        y = CGRectGetMaxY(v) + 6;
    CGRect bg = NSMakeRect(x, y, size.width + 10, size.height + 4);
    [[NSColor colorWithCalibratedWhite:0.0 alpha:0.55] setFill];
    NSBezierPath *rounded = [NSBezierPath bezierPathWithRoundedRect:bg xRadius:5 yRadius:5];
    [rounded fill];
    [label drawAtPoint:NSMakePoint(x + 5, y + 2) withAttributes:attrs];
}

- (void)drawMagnifier {
    const CGFloat size = 200.0, zoom = 4.0;
    NSPoint c = _cursor;
    NSPoint origin = NSMakePoint(c.x + 16, c.y + 16);
    if (origin.x + size > self.bounds.size.width)
        origin.x = c.x - 16 - size;
    if (origin.y + size > self.bounds.size.height)
        origin.y = c.y - 16 - size;
    CGFloat region = size / zoom * self.sf;
    CGFloat sx = c.x * self.sf - region / 2, sy = c.y * self.sf - region / 2;
    sx = MAX(0, MIN(_pixelW - region, sx));
    sy = MAX(0, MIN(_pixelH - region, sy));
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
                                                                    pixelsWide:size
                                                                    pixelsHigh:size
                                                                 bitsPerSample:8
                                                               samplesPerPixel:4
                                                                      hasAlpha:YES
                                                                      isPlanar:NO
                                                                colorSpaceName:NSDeviceRGBColorSpace
                                                                   bytesPerRow:size * 4
                                                                  bitsPerPixel:32];
    NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:ctx];
    CGContextRef cg = ctx.CGContext;
    CGContextSetInterpolationQuality(cg, kCGInterpolationNone);
    if (_image) {
        CGImageRef img = [_image CGImageForProposedRect:NULL context:nil hints:nil];
        CGImageRef cropped = CGImageCreateWithImageInRect(img, CGRectMake(sx, sy, region, region));
        CGContextDrawImage(cg, CGRectMake(0, 0, size, size), cropped);
        CGImageRelease(cropped);
    }
    [NSGraphicsContext restoreGraphicsState];
    NSImage *zoomed = [[NSImage alloc] initWithSize:NSMakeSize(size, size)];
    [zoomed addRepresentation:rep];
    [[NSColor colorWithCalibratedWhite:0.08 alpha:0.92] setFill];
    NSRectFill(NSMakeRect(origin.x - 1, origin.y - 1, size + 2, size + 2));
    [zoomed drawInRect:NSMakeRect(origin.x, origin.y, size, size)];
    [[NSColor colorWithCalibratedWhite:1.0 alpha:0.85] setStroke];
    NSBezierPath *hCross = [NSBezierPath bezierPath];
    [hCross moveToPoint:NSMakePoint(origin.x, origin.y + size / 2 + 0.5)];
    [hCross lineToPoint:NSMakePoint(origin.x + size, origin.y + size / 2 + 0.5)];
    hCross.lineWidth = 1;
    [hCross stroke];
    NSBezierPath *vCross = [NSBezierPath bezierPath];
    [vCross moveToPoint:NSMakePoint(origin.x + size / 2 + 0.5, origin.y)];
    [vCross lineToPoint:NSMakePoint(origin.x + size / 2 + 0.5, origin.y + size)];
    vCross.lineWidth = 1;
    [vCross stroke];
    [[NSColor colorWithCalibratedWhite:1.0 alpha:0.9] setStroke];
    NSBezierPath *border = [NSBezierPath bezierPathWithRect:NSMakeRect(origin.x, origin.y, size, size)];
    border.lineWidth = 1;
    [border stroke];
    int px = (int)llround(c.x * self.sf), py = (int)llround(c.y * self.sf);
    px = MAX(0, MIN(_pixelW - 1, px));
    py = MAX(0, MIN(_pixelH - 1, py));
    NSColor *rgb = [self pixelAtX:px y:py];
    NSString *text = [NSString stringWithFormat:@"%d, %d  rgb(%d, %d, %d)", px, py,
                                                (int)llround(rgb.redComponent * 255),
                                                (int)llround(rgb.greenComponent * 255),
                                                (int)llround(rgb.blueComponent * 255)];
    NSDictionary *attrs = @{
        NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:11 weight:NSFontWeightMedium],
        NSForegroundColorAttributeName: NSColor.whiteColor,
    };
    NSSize textSize = [text sizeWithAttributes:attrs];
    CGRect textBg = NSMakeRect(origin.x, origin.y + size - textSize.height - 12, textSize.width + 10, textSize.height + 4);
    [[NSColor colorWithCalibratedWhite:0.0 alpha:0.6] setFill];
    NSBezierPath *tb = [NSBezierPath bezierPathWithRoundedRect:textBg xRadius:5 yRadius:5];
    [tb fill];
    [text drawAtPoint:NSMakePoint(origin.x + 5, origin.y + size - textSize.height - 8) withAttributes:attrs];
}
@end

// ───────────────────────── FFI 入口（阶段一） ─────────────────────────
int fasty_overlay_show(void *cgImage, int originX, int originY, double scale,
                       const char *framesJson, const char *mode, FastyOverlayCallback callback) {
    NSCAssert(NSThread.isMainThread, @"Capture overlay requires the main thread");
    @autoreleasepool {
        CGImageRef image = (CGImageRef)cgImage;
        if (!image)
            return 1;
        @try {
            CGFloat w = CGImageGetWidth(image);
            CGFloat h = CGImageGetHeight(image);
            CGFloat sf = scale > 0 ? scale : 2.0;
            // 按物理尺寸匹配目标显示器，用其 AppKit 逻辑坐标定位窗口（bottom-left 原点）
            NSScreen *target = nil;
            for (NSScreen *candidate in NSScreen.screens) {
                NSSize pts = candidate.frame.size;
                NSSize px = NSMakeSize(pts.width * candidate.backingScaleFactor,
                                       pts.height * candidate.backingScaleFactor);
                if (fabs(px.width - w) < 1 && fabs(px.height - h) < 1) {
                    target = candidate;
                    break;
                }
            }
            if (!target)
                target = NSScreen.mainScreen;
            FastyCaptureOverlayPanel *panel = [[FastyCaptureOverlayPanel alloc]
                initWithContentRect:target.frame
                          styleMask:NSWindowStyleMaskBorderless
                            backing:NSBackingStoreBuffered
                              defer:NO];
            panel.releasedWhenClosed = NO;
            panel.opaque = YES;
            panel.backgroundColor = NSColor.blackColor;
            panel.hasShadow = NO;
            panel.level = NSScreenSaverWindowLevel;
            panel.hidesOnDeactivate = YES;
            panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
            FastyCaptureOverlayView *view = [[FastyCaptureOverlayView alloc] initWithFrame:NSMakeRect(0, 0, target.frame.size.width, target.frame.size.height)];
            view.cgImage = cgImage;
            view.originX = originX;
            view.originY = originY;
            view.scale = sf;
            view.screenFrame = target.frame;
            view.callback = callback;
            view.mode = mode ? [NSString stringWithUTF8String:mode] : @"area";
            view.frames = @[];
            if (framesJson && framesJson[0]) {
                NSData *data = [NSData dataWithBytes:framesJson length:strlen(framesJson)];
                NSArray *parsed = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
                if ([parsed isKindOfClass:NSArray.class])
                    view.frames = parsed;
            }
            [view setupWithImage:image];
            panel.contentView = view;
            [panel makeKeyAndOrderFront:nil];
            [panel makeFirstResponder:view];
            return 0;
        } @catch (NSException *exception) {
            NSLog(@"Capture overlay creation failed: %@", exception.name);
            return 1;
        }
    }
}