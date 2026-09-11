// @author ixxxxoooo
// 原生截图覆盖层 — 阶段一：冻结画面框选（Snipaste 风格）
// 全程 AppKit 主线程，不经过 WebView/IPC，零延迟交互。
#import "capture-overlay.h"
#import <ImageIO/ImageIO.h>

static const CGFloat kHandleSize = 7.0;
static const CGFloat kSnapThreshold = 8.0; // 物理像素
// 最近一次选区（物理像素），供 R 键重复，跨覆盖层实例缓存
static CGRect kLastSelection;
static BOOL kHasLastSelection = NO;
static NSColor *kSelColor(void) {
    // 参考常见截图工具：亮绿色选区描边
    return [NSColor colorWithCalibratedRed:0.20 green:0.84 blue:0.36 alpha:1.0];
}

// 当前活跃覆盖层窗口（强引用，避免 ARC 下 show 返回后窗口被释放）
static FastyCaptureOverlayPanel *gOverlayPanel = nil;

/// 安全关闭并释放覆盖层：先断委托，再清强引用，最后 close。
/// 禁止在 windowWillClose 里对 gOverlayPanel 赋值触发 self-release。
void FastyOverlayDismissPanel(FastyCaptureOverlayPanel *panel) {
    if (!panel)
        return;
    NSLog(@"FastyOverlay: dismiss panel=%p g=%p", panel, gOverlayPanel);
    panel.delegate = nil;
    if (gOverlayPanel == panel)
        gOverlayPanel = nil;
    [panel orderOut:nil];
    [panel close];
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
    NSPoint _lastPoint;      // 视图坐标（光标/准线）
    NSPoint _dragStartImg;   // 拖拽起点（图像像素），创建/移动过程中保持不变
    FastyDragMode _dragMode;
    NSInteger _resizeHandle;
    NSPoint _cursor;
    BOOL _cursorInside;
    BOOL _isWindowMode;
    BOOL _returnPathOnly;
    BOOL _finished;
    BOOL _didDrag;
    NSDictionary *_hoverFrame;
}

- (BOOL)isFlipped { return YES; }
- (BOOL)isOpaque { return NO; }
- (BOOL)acceptsFirstResponder { return YES; }
- (BOOL)acceptsFirstMouse:(NSEvent *)event { return YES; }
- (void)viewDidMoveToWindow { [self.window makeFirstResponder:self]; }

- (NSImage *)displayImage { return _image; }

- (void)setupWithImage:(CGImageRef)image {
    // show 成功后 Rust 不再 release：此处接管 capture 返回的那份 retain
    if (self.cgImage && self.cgImage != (void *)image) {
        CGImageRelease((CGImageRef)self.cgImage);
        self.cgImage = NULL;
    }
    self.cgImage = (void *)image;
    _pixelW = (NSInteger)CGImageGetWidth(image);
    _pixelH = (NSInteger)CGImageGetHeight(image);
    // 逻辑点尺寸：与覆盖层 bounds 一致（图像已是 points×backing 像素）
    NSSize logicalSize = self.bounds.size;
    if (logicalSize.width < 1 || logicalSize.height < 1)
        logicalSize = NSMakeSize(_pixelW / MAX(self.sf, 0.5), _pixelH / MAX(self.sf, 0.5));
    _image = [[NSImage alloc] initWithCGImage:image size:logicalSize];

    // 像素缓冲供放大镜读色（图像此时应为 sRGB）
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    if (!space)
        space = CGColorSpaceCreateDeviceRGB();
    size_t bpr = (size_t)_pixelW * 4;
    if (_pixels) {
        free(_pixels);
        _pixels = NULL;
    }
    _pixels = calloc(1, bpr * (size_t)_pixelH);
    if (_pixels && space) {
        CGContextRef ctx = CGBitmapContextCreate(
            _pixels, (size_t)_pixelW, (size_t)_pixelH, 8, bpr, space,
            (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
        if (ctx) {
            CGContextDrawImage(ctx, CGRectMake(0, 0, _pixelW, _pixelH), image);
            CGContextRelease(ctx);
        }
    }
    CGColorSpaceRelease(space);

    unsigned int sample = 0;
    if (_pixels) {
        NSInteger mid = ((_pixelH / 2) * _pixelW + (_pixelW / 2)) * 4;
        sample = _pixels[mid] + _pixels[mid + 1] + _pixels[mid + 2];
    }
    NSLog(@"FastyOverlay: setup display=%p px=%ldx%ld logical=%@ midRGBSum=%u cs=%@",
          self.cgImage, (long)_pixelW, (long)_pixelH, NSStringFromSize(logicalSize), sample,
          CGImageGetColorSpace(image));

    // 调试：落盘 PNG，打开 /tmp/fasty-overlay-debug.png 可判断捕获是否有图
    NSURL *url = [NSURL fileURLWithPath:@"/tmp/fasty-overlay-debug.png"];
    CGImageDestinationRef dest = CGImageDestinationCreateWithURL(
        (__bridge CFURLRef)url, CFSTR("public.png"), 1, NULL);
    if (dest) {
        CGImageDestinationAddImage(dest, image, NULL);
        BOOL ok = CGImageDestinationFinalize(dest);
        CFRelease(dest);
        NSLog(@"FastyOverlay: debug PNG %@ -> %@", url.path, ok ? @"ok" : @"FAIL");
    }

    _isWindowMode = [self.mode isEqualToString:@"window"];
    _returnPathOnly = self.outputPath.length > 0;
}

- (void)dealloc {
    NSLog(@"FastyOverlay: view dealloc cgImage=%p", self.cgImage);
    if (_pixels) {
        free(_pixels);
        _pixels = NULL;
    }
    if (self.cgImage) {
        CGImageRelease((CGImageRef)self.cgImage);
        self.cgImage = NULL;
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
    // 仅窗口模式吸附到窗口边缘；区域模式只吸附屏幕边缘
    if (_isWindowMode) {
        for (NSDictionary *frame in self.frames) {
            CGFloat fx = [frame[@"x"] doubleValue], fy = [frame[@"y"] doubleValue];
            CGFloat fw = [frame[@"w"] doubleValue], fh = [frame[@"h"] doubleValue];
            [self snapEdge:fx to:&targetL withDist:&bestL flag:1 flags:&flags];
            [self snapEdge:(fx + fw) to:&targetR withDist:&bestR flag:2 flags:&flags];
            [self snapEdge:fy to:&targetT withDist:&bestT flag:4 flags:&flags];
            [self snapEdge:(fy + fh) to:&targetB withDist:&bestB flag:8 flags:&flags];
        }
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
    return [self frameUnderPoint:p];
}

// 命中光标下最上层可见窗口（仅窗口模式；列表已按前→后排序）
- (NSDictionary *)frameUnderPoint:(NSPoint)p {
    if (!_isWindowMode)
        return nil;
    NSPoint img = [self viewToImage:p];
    // 只取最上层：CGWindowList 前→后，第一个包含光标的即当前顶层窗口。
    // 不再回退到「面积更小的下层窗」，否则会误识别被挡住的后面窗口。
    for (NSDictionary *frame in self.frames) {
        CGRect fr = CGRectMake([frame[@"x"] doubleValue], [frame[@"y"] doubleValue],
                               [frame[@"w"] doubleValue], [frame[@"h"] doubleValue]);
        if (CGRectContainsPoint(fr, img))
            return frame;
    }
    return nil;
}

// 将窗口帧直接设为选区并进入标注（窗口模式点击 / 悬停确认）
- (void)applyFrame:(NSDictionary *)frame {
    _sel = CGRectMake([frame[@"x"] doubleValue], [frame[@"y"] doubleValue],
                      [frame[@"w"] doubleValue], [frame[@"h"] doubleValue]);
    [self clampSelection];
    if (!_hasSelection)
        return;
    _dragMode = FastyDragNone;
    [self rememberSelection];
    NSLog(@"FastyOverlay: apply window frame app=%@ title=%@ sel=(%.0f,%.0f %.0fx%.0f)",
          frame[@"app"], frame[@"title"],
          _sel.origin.x, _sel.origin.y, _sel.size.width, _sel.size.height);
    if (_returnPathOnly) {
        [self exportSelectionAndFinish];
        return;
    }
    [self enterEditMode];
}

// 记录最近一次选区，供 R 键重复（物理像素，跨会话静态缓存）
- (void)rememberSelection {
    if (_hasSelection && _sel.size.width >= 1 && _sel.size.height >= 1) {
        kLastSelection = _sel;
        kHasLastSelection = YES;
    }
}

// 把选区夹取到图像边界内
- (void)clampSelection {
    CGFloat x0 = MAX(0, _sel.origin.x);
    CGFloat y0 = MAX(0, _sel.origin.y);
    CGFloat x1 = MIN(_pixelW, CGRectGetMaxX(_sel));
    CGFloat y1 = MIN(_pixelH, CGRectGetMaxY(_sel));
    _sel = CGRectMake(x0, y0, MAX(0, x1 - x0), MAX(0, y1 - y0));
    _hasSelection = _sel.size.width >= 1 && _sel.size.height >= 1;
}

// 裁剪当前选区为 CGImage（调用方负责 CGImageRelease）
- (CGImageRef)selectionImage {
    CGRect region = CGRectMake(floor(_sel.origin.x), floor(_sel.origin.y),
                               ceil(_sel.size.width), ceil(_sel.size.height));
    region.origin.x = MAX(0, region.origin.x);
    region.origin.y = MAX(0, region.origin.y);
    region.size.width = MIN(region.size.width, _pixelW - region.origin.x);
    region.size.height = MIN(region.size.height, _pixelH - region.origin.y);
    if (region.size.width < 1 || region.size.height < 1)
        return nil;
    return CGImageCreateWithImageInRect((CGImageRef)self.cgImage, region);
}

// 放大镜色值格式：默认 rgb()，按住 Shift 显示 hex（Snipaste 语义）
- (NSString *)colorStringFor:(NSColor *)rgb {
    int r = (int)llround(rgb.redComponent * 255);
    int g = (int)llround(rgb.greenComponent * 255);
    int b = (int)llround(rgb.blueComponent * 255);
    if ([NSEvent modifierFlags] & NSEventModifierFlagShift)
        return [NSString stringWithFormat:@"#%02X%02X%02X", r, g, b];
    return [NSString stringWithFormat:@"rgb(%d, %d, %d)", r, g, b];
}

// 取光标像素色值并复制（Snipaste C 键）
- (void)copyColorValue {
    int px = (int)llround(_cursor.x * self.sf), py = (int)llround(_cursor.y * self.sf);
    px = MAX(0, MIN(_pixelW - 1, px));
    py = MAX(0, MIN(_pixelH - 1, py));
    NSString *text = [self colorStringFor:[self pixelAtX:px y:py]];
    NSPasteboard *pb = [NSPasteboard generalPasteboard];
    [pb clearContents];
    [pb setString:text forType:NSPasteboardTypeString];
}

// Enter / 双击：复制当前选区到剪贴板并退出（Snipaste 语义）。
// 轻量 path 模式则导出文件路径（供 OCR / screenCapture），不走「复制后关闭」。
- (void)confirmAndCopy {
    if (!_hasSelection)
        return;
    if (_returnPathOnly) {
        [self exportSelectionAndFinish];
        return;
    }
    CGImageRef cropped = [self selectionImage];
    if (!cropped)
        return;
    NSMutableData *data = [NSMutableData new];
    CGImageDestinationRef dest = CGImageDestinationCreateWithData(
        (__bridge CFMutableDataRef)data, CFSTR("public.png"), 1, NULL);
    if (dest) {
        CGImageDestinationAddImage(dest, cropped, NULL);
        CGImageDestinationFinalize(dest);
        CFRelease(dest);
    }
    CGImageRelease(cropped);
    if (data.length) {
        NSPasteboard *pb = [NSPasteboard generalPasteboard];
        [pb clearContents];
        [pb setData:data forType:NSPasteboardTypePNG];
    }
    [self rememberSelection];
    _finished = YES;
    if (self.callback)
        self.callback(0, NULL);
    FastyOverlayDismissPanel((FastyCaptureOverlayPanel *)self.window);
}

- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    [self.window makeFirstResponder:self];
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _lastPoint = p;
    _cursor = p;
    _cursorInside = YES;
    NSPoint img = [self viewToImage:p];
    _dragStartImg = img;
    // 双击：确认选区（edit→进入标注；path→导出路径）。Enter 才是复制并退出。
    if (event.clickCount == 2 && _hasSelection) {
        [self rememberSelection];
        if (_returnPathOnly) {
            [self exportSelectionAndFinish];
        } else {
            [self enterEditMode];
        }
        return;
    }
    NSInteger handle = [self handleAtPoint:p];
    if (handle >= 0) {
        _dragMode = FastyDragResize;
        _resizeHandle = handle;
        _selStart = _sel;
        return;
    }
    if (_hasSelection && CGRectContainsPoint([self imageToView:_sel], p)) {
        _dragMode = FastyDragMove;
        _selStart = _sel;
        return;
    }
    _dragMode = FastyDragCreate;
    _didDrag = NO;
    // 窗口模式单击即选中；区域模式只框选，不做智能窗口命中
    if (_isWindowMode) {
        NSDictionary *frame = [self frameUnderPoint:p];
        if (frame) {
            [self applyFrame:frame];
            return;
        }
    }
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
    _didDrag = YES;
    NSPoint img = [self viewToImage:p];
    switch (_dragMode) {
        case FastyDragCreate: {
            // 起点必须固定为 mouseDown 的 _dragStartImg，绝不能每帧改写起点
            CGFloat x0 = MIN(_dragStartImg.x, img.x), y0 = MIN(_dragStartImg.y, img.y);
            CGFloat x1 = MAX(_dragStartImg.x, img.x), y1 = MAX(_dragStartImg.y, img.y);
            x0 = MAX(0, x0); y0 = MAX(0, y0);
            x1 = MIN(_pixelW, x1); y1 = MIN(_pixelH, y1);
            _sel = CGRectMake(x0, y0, MAX(0, x1 - x0), MAX(0, y1 - y0));
            _hasSelection = _sel.size.width >= 1 && _sel.size.height >= 1;
            break;
        }
        case FastyDragMove: {
            CGFloat dx = img.x - _dragStartImg.x, dy = img.y - _dragStartImg.y;
            CGFloat nx = _selStart.origin.x + dx, ny = _selStart.origin.y + dy;
            nx = MAX(0, MIN(_pixelW - _selStart.size.width, nx));
            ny = MAX(0, MIN(_pixelH - _selStart.size.height, ny));
            _sel = CGRectMake(nx, ny, _selStart.size.width, _selStart.size.height);
            break;
        }
        case FastyDragResize:
            [self resizeWithHandle:_resizeHandle imagePoint:img];
            break;
        default:
            break;
    }
    // 创建/移动/缩放均吸附屏幕与窗口边缘（Snipaste 实时吸附）
    if (_dragMode != FastyDragNone) {
        CGRect snapped = _sel;
        [self snapRect:&snapped];
        _sel = snapped;
    }
    _lastPoint = p; // 仅更新光标，不作为框选起点
    self.needsDisplay = YES;
}

- (void)mouseUp:(NSEvent *)event {
    if (_dragMode == FastyDragCreate) {
        _dragMode = FastyDragNone;
        // 未拖动 = 单击：仅窗口模式选中光标下窗口；区域模式忽略
        if (!_didDrag) {
            if (_isWindowMode) {
                NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
                NSDictionary *frame = [self frameUnderPoint:p];
                if (frame) {
                    [self applyFrame:frame];
                    // 窗口模式点选后同样进入标注（松开即出工具栏）
                    if (!_returnPathOnly && _hasSelection) {
                        [self rememberSelection];
                        [self enterEditMode];
                    }
                    return;
                }
            }
            _hasSelection = NO;
            self.needsDisplay = YES;
            return;
        }
        if (!_hasSelection || _sel.size.width < 3 || _sel.size.height < 3) {
            _hasSelection = NO;
            self.needsDisplay = YES;
            return;
        }
        [self rememberSelection];
        if (_returnPathOnly) {
            [self exportSelectionAndFinish];
            return;
        }
        // 松开鼠标 → 进入标注，工具栏贴在选区下边缘
        [self enterEditMode];
        return;
    }
    if (_dragMode == FastyDragMove || _dragMode == FastyDragResize) {
        _dragMode = FastyDragNone;
        if (_hasSelection && _sel.size.width >= 3 && _sel.size.height >= 3) {
            [self rememberSelection];
            // 调整选区后不自动进编辑；用户已在阶段一可继续改，双击或再次拖出新框再进
        }
        self.needsDisplay = YES;
        return;
    }
    _dragMode = FastyDragNone;
    self.needsDisplay = YES;
}

- (void)mouseMoved:(NSEvent *)event {
    NSPoint p = [self convertPoint:event.locationInWindow fromView:nil];
    _cursor = p;
    _cursorInside = YES;
    // 仅窗口模式做悬停检测（区域模式不显示智能窗口框）
    _hoverFrame = (_isWindowMode && !_hasSelection) ? [self frameUnderPoint:p] : nil;
    self.needsDisplay = YES;
}

- (void)mouseExited:(NSEvent *)event {
    _cursorInside = NO;
    _hoverFrame = nil;
    self.needsDisplay = YES;
}

// Snipaste：有选区时右键重新框选，无选区时取消
- (void)rightMouseDown:(NSEvent *)event {
    if (_hasSelection) {
        _hasSelection = NO;
        _dragMode = FastyDragNone;
        _hoverFrame = nil;
        self.needsDisplay = YES;
        return;
    }
    [self cancel];
}
- (void)cancelOperation:(id)sender { [self cancel]; }

- (void)keyDown:(NSEvent *)event {
    BOOL shift = (event.modifierFlags & NSEventModifierFlagShift) != 0;
    BOOL ctrl = (event.modifierFlags & (NSEventModifierFlagControl | NSEventModifierFlagCommand)) != 0;
    NSString *chars = event.charactersIgnoringModifiers.lowercaseString;
    switch (event.keyCode) {
        case 53: // Esc
            [self cancel];
            return;
        case 36: // Enter：复制并退出
            [self confirmAndCopy];
            return;
        case 123:
            [self handleArrow:123 shift:shift ctrl:ctrl];
            return;
        case 124:
            [self handleArrow:124 shift:shift ctrl:ctrl];
            return;
        case 125:
            [self handleArrow:125 shift:shift ctrl:ctrl];
            return;
        case 126:
            [self handleArrow:126 shift:shift ctrl:ctrl];
            return;
        default:
            break;
    }
    // Ctrl/Cmd+A：选区铺满整屏
    if (ctrl && [chars isEqualToString:@"a"]) {
        _sel = CGRectMake(0, 0, _pixelW, _pixelH);
        _hasSelection = YES;
        self.needsDisplay = YES;
        return;
    }
    // R：重复上次选区
    if (!ctrl && [chars isEqualToString:@"r"] && kHasLastSelection) {
        _sel = kLastSelection;
        [self clampSelection];
        self.needsDisplay = YES;
        return;
    }
    // C：复制光标像素色值（Snipaste 放大镜取色）
    if (!ctrl && [chars isEqualToString:@"c"]) {
        [self copyColorValue];
        return;
    }
    // W A S D：逐像素移动光标（配合放大镜精确定位）
    if (!ctrl && !shift && chars.length == 1) {
        unichar c = [chars characterAtIndex:0];
        CGFloat dx = 0, dy = 0;
        if (c == 'w') dy = -1;
        else if (c == 's') dy = 1;
        else if (c == 'a') dx = -1;
        else if (c == 'd') dx = 1;
        else {
            [super keyDown:event];
            return;
        }
        [self moveCursorByDX:dx dy:dy];
        return;
    }
    [super keyDown:event];
}

// 方向键：默认移动 1px；Shift 缩小 1px；Ctrl/Cmd 扩展到屏幕边界（Snipaste 语义）
- (void)handleArrow:(NSInteger)code shift:(BOOL)shift ctrl:(BOOL)ctrl {
    if (!_hasSelection)
        return;
    CGRect r = _sel;
    if (ctrl) {
        if (code == 123) {
            r.size.width += r.origin.x;
            r.origin.x = 0;
        } else if (code == 124) {
            r.size.width = _pixelW - r.origin.x;
        } else if (code == 126) {
            r.size.height += r.origin.y;
            r.origin.y = 0;
        } else if (code == 125) {
            r.size.height = _pixelH - r.origin.y;
        }
    } else if (shift) {
        if (code == 123) {
            r.origin.x += 1;
            r.size.width -= 1;
        } else if (code == 124) {
            r.size.width -= 1;
        } else if (code == 126) {
            r.origin.y += 1;
            r.size.height -= 1;
        } else if (code == 125) {
            r.size.height -= 1;
        }
        if (r.size.width < 1)
            r.size.width = 1;
        if (r.size.height < 1)
            r.size.height = 1;
    } else {
        if (code == 123)
            r.origin.x -= 1;
        else if (code == 124)
            r.origin.x += 1;
        else if (code == 126)
            r.origin.y -= 1;
        else if (code == 125)
            r.origin.y += 1;
    }
    _sel = r;
    [self clampSelection];
    self.needsDisplay = YES;
}

- (void)moveCursorByDX:(CGFloat)dx dy:(CGFloat)dy {
    _cursor = NSMakePoint(_cursor.x + dx, _cursor.y + dy);
    _cursor.x = MAX(0, MIN(self.bounds.size.width, _cursor.x));
    _cursor.y = MAX(0, MIN(self.bounds.size.height, _cursor.y));
    _cursorInside = YES;
    _lastPoint = _cursor;
    if (_dragMode == FastyDragCreate) {
        NSPoint img = [self viewToImage:_cursor];
        CGFloat x0 = MIN(_dragStartImg.x, img.x), y0 = MIN(_dragStartImg.y, img.y);
        CGFloat x1 = MAX(_dragStartImg.x, img.x), y1 = MAX(_dragStartImg.y, img.y);
        x0 = MAX(0, x0); y0 = MAX(0, y0);
        x1 = MIN(_pixelW, x1); y1 = MIN(_pixelH, y1);
        _sel = CGRectMake(x0, y0, MAX(0, x1 - x0), MAX(0, y1 - y0));
        _hasSelection = _sel.size.width >= 1 && _sel.size.height >= 1;
    }
    self.needsDisplay = YES;
}

- (void)cancel {
    if (_finished)
        return;
    _finished = YES;
    NSLog(@"FastyOverlay: cancel");
    if (self.callback)
        self.callback(0, NULL);
    FastyOverlayDismissPanel((FastyCaptureOverlayPanel *)self.window);
}

// 轻量框选模式：裁剪当前选区并原样导出到指定路径，不进入标注编辑（供 OCR / screenCapture 复用）。
- (void)exportSelectionAndFinish {
    if (_finished || !_hasSelection)
        return;
    CGRect region = CGRectMake(floor(_sel.origin.x), floor(_sel.origin.y),
                               ceil(_sel.size.width), ceil(_sel.size.height));
    // 夹取到图像范围内，避免边缘舍入越界
    region.origin.x = MAX(0, region.origin.x);
    region.origin.y = MAX(0, region.origin.y);
    region.size.width = MIN(region.size.width, _pixelW - region.origin.x);
    region.size.height = MIN(region.size.height, _pixelH - region.origin.y);
    if (region.size.width < 1 || region.size.height < 1)
        return;
    CGImageRef full = (CGImageRef)self.cgImage;
    CGImageRef cropped = CGImageCreateWithImageInRect(full, region);
    BOOL ok = NO;
    if (cropped) {
        NSURL *url = [NSURL fileURLWithPath:self.outputPath];
        CGImageDestinationRef dest = CGImageDestinationCreateWithURL(
            (__bridge CFURLRef)url, CFSTR("public.png"), 1, NULL);
        if (dest) {
            CGImageDestinationAddImage(dest, cropped, NULL);
            ok = CGImageDestinationFinalize(dest);
            CFRelease(dest);
        }
        CGImageRelease(cropped);
    }
    _finished = YES;
    NSLog(@"FastyOverlay: path export ok=%d path=%@", ok, self.outputPath);
    if (self.callback)
        self.callback(ok ? 3 : 0, ok ? self.outputPath.UTF8String : NULL);
    FastyOverlayDismissPanel((FastyCaptureOverlayPanel *)self.window);
}

// 进入阶段二：保留冻结底图 NSImageView，仅替换上层为编辑视图；松手后工具栏贴选区下边缘
- (void)enterEditMode {
    if (_finished || !_hasSelection)
        return;
    _finished = YES;
    CGRect region = CGRectMake(floor(_sel.origin.x), floor(_sel.origin.y),
                               ceil(_sel.size.width), ceil(_sel.size.height));
    FastyOverlayCallback cb = self.callback;
    CGFloat sf = self.sf;
    int ox = self.originX, oy = self.originY;
    void *img = self.cgImage;
    NSLog(@"FastyOverlay: enterEditMode region=(%.0f,%.0f,%.0f,%.0f) image=%p",
          region.origin.x, region.origin.y, region.size.width, region.size.height, img);
    NSWindow *win = self.window;
    NSView *root = win.contentView;
    NSRect editorFrame = self.bounds;
    // editor 的 NSImage 会再 retain 一次；本视图随后 removeFromSuperview → dealloc，
    // 释放接管的那份 CGImage retain；底图 NSImageView 继续显示冻结画面。
    FastyScreenshotEditorView *editor = [[FastyScreenshotEditorView alloc]
        initWithRegion:region image:img originX:ox originY:oy
                 scale:sf callback:cb];
    editor.frame = editorFrame;
    editor.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    // 优先：root = 底图 + overlay；只换上层，避免 CGContext 重绘冻结图发黑
    // 注意：removeFromSuperview / 替换 contentView 可能立刻 dealloc 本实例，之后禁止再碰 self
    if (root && root != self) {
        [self removeFromSuperview];
        [root addSubview:editor];
    } else {
        win.contentView = editor;
    }
    [NSApp activateIgnoringOtherApps:YES];
    [win makeKeyAndOrderFront:nil];
    [win makeFirstResponder:editor];
    [editor layoutToolbar];
    // fittingSize 在首帧可能为 0，下一 runloop 再贴一次下边缘
    dispatch_async(dispatch_get_main_queue(), ^{
        [editor layoutToolbar];
    });
    if (cb)
        cb(1, NULL);
}

// ───────────────────────── 绘制（阶段一） ─────────────────────────
- (void)drawRect:(NSRect)dirtyRect {
    NSRect bounds = self.bounds;
    static BOOL loggedFirstDraw = NO;
    if (!loggedFirstDraw) {
        NSLog(@"FastyOverlay: first drawRect bounds=%@ hasImage=%d hasSel=%d",
              NSStringFromRect(bounds), _image != nil, (int)_hasSelection);
        loggedFirstDraw = YES;
    }
    // 底图由同级 NSImageView 绘制；此处只画半透明遮罩与交互 UI
    if (!_hasSelection) {
        [[NSColor colorWithCalibratedWhite:0.0 alpha:0.4] setFill];
        NSRectFillUsingOperation(bounds, NSCompositingOperationSourceOver);
    } else {
        CGRect v = [self imageToView:_sel];
        [[NSColor colorWithCalibratedWhite:0.0 alpha:0.4] setFill];
        NSRectFillUsingOperation(NSMakeRect(0, 0, bounds.size.width, v.origin.y), NSCompositingOperationSourceOver);
        NSRectFillUsingOperation(NSMakeRect(0, CGRectGetMaxY(v), bounds.size.width, bounds.size.height - CGRectGetMaxY(v)), NSCompositingOperationSourceOver);
        NSRectFillUsingOperation(NSMakeRect(0, v.origin.y, v.origin.x, v.size.height), NSCompositingOperationSourceOver);
        NSRectFillUsingOperation(NSMakeRect(CGRectGetMaxX(v), v.origin.y, bounds.size.width - CGRectGetMaxX(v), v.size.height), NSCompositingOperationSourceOver);
        [kSelColor() setStroke];
        NSBezierPath *path = [NSBezierPath bezierPathWithRect:NSMakeRect(v.origin.x + 1, v.origin.y + 1, MAX(1, v.size.width - 2), MAX(1, v.size.height - 2))];
        path.lineWidth = 2;
        [path stroke];
        [self drawHandles:v];
        [self drawSizeLabel:v];
    }
    // 窗口模式：悬停窗口高亮 + 标题（智能识别反馈）
    if (_isWindowMode && !_hasSelection && _cursorInside && _hoverFrame) {
        CGRect fr = CGRectMake([_hoverFrame[@"x"] doubleValue], [_hoverFrame[@"y"] doubleValue],
                               [_hoverFrame[@"w"] doubleValue], [_hoverFrame[@"h"] doubleValue]);
        CGRect v = [self imageToView:fr];
        [[NSColor colorWithCalibratedRed:0.20 green:0.84 blue:0.36 alpha:0.25] setFill];
        NSRectFillUsingOperation(v, NSCompositingOperationSourceOver);
        [kSelColor() setStroke];
        NSBezierPath *p = [NSBezierPath bezierPathWithRect:v];
        p.lineWidth = 2.5;
        [p stroke];
        NSString *label = _hoverFrame[@"title"] ?: _hoverFrame[@"app"] ?: @"";
        if (label.length > 0) {
            NSDictionary *attrs = @{
                NSFontAttributeName: [NSFont systemFontOfSize:12 weight:NSFontWeightSemibold],
                NSForegroundColorAttributeName: NSColor.whiteColor,
                NSBackgroundColorAttributeName: [NSColor colorWithCalibratedWhite:0 alpha:0.55],
            };
            NSSize ts = [label sizeWithAttributes:attrs];
            NSRect badge = NSMakeRect(v.origin.x, MAX(0, v.origin.y - ts.height - 6),
                                      MIN(ts.width + 12, bounds.size.width - v.origin.x), ts.height + 4);
            [[NSColor colorWithCalibratedWhite:0 alpha:0.55] setFill];
            NSRectFillUsingOperation(badge, NSCompositingOperationSourceOver);
            [label drawAtPoint:NSMakePoint(badge.origin.x + 6, badge.origin.y + 2) withAttributes:@{
                NSFontAttributeName: [NSFont systemFontOfSize:12 weight:NSFontWeightSemibold],
                NSForegroundColorAttributeName: NSColor.whiteColor,
            }];
        }
    }
    // 鼠标进入即显示十字准线与放大镜（Snipaste 自动出现）
    if (_cursorInside) {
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
        [self drawMagnifier];
    }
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
        if (img) {
            CGImageRef cropped = CGImageCreateWithImageInRect(img, CGRectMake(sx, sy, region, region));
            if (cropped) {
                CGContextDrawImage(cg, CGRectMake(0, 0, size, size), cropped);
                CGImageRelease(cropped);
            }
        }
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
    NSString *text = [NSString stringWithFormat:@"%d, %d  %@", px, py, [self colorStringFor:rgb]];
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
                       const char *framesJson, const char *mode, const char *outputPath,
                       FastyOverlayCallback callback) {
    NSCAssert(NSThread.isMainThread, @"Capture overlay requires the main thread");
    // 禁止用短生命周期 @autoreleasepool 包住 NSWindow 创建：池 drain 会提前释放
    // AppKit 内部 autorelease 对象，随后在 NSApplication run 的 pool pop 时 SIGSEGV。
    CGImageRef image = (CGImageRef)cgImage;
    if (!image) {
        NSLog(@"FastyOverlay: show failed — null CGImage");
        return 1;
    }
    @try {
        if (gOverlayPanel) {
            NSLog(@"FastyOverlay: replacing existing panel=%p", gOverlayPanel);
            FastyOverlayDismissPanel(gOverlayPanel);
        }
        CGFloat w = CGImageGetWidth(image);
        CGFloat h = CGImageGetHeight(image);
        NSPoint mouse = [NSEvent mouseLocation];
        NSScreen *target = nil;
        for (NSScreen *candidate in NSScreen.screens) {
            if (NSMouseInRect(mouse, candidate.frame, NO)) {
                target = candidate;
                break;
            }
        }
        if (!target)
            target = NSScreen.mainScreen;
        if (!target) {
            NSLog(@"FastyOverlay: show failed — no NSScreen");
            return 2;
        }
        // 真实缩放系数 = 捕获像素 / 屏幕逻辑点
        CGFloat backing = target.backingScaleFactor > 0 ? target.backingScaleFactor : 1.0;
        CGFloat sf = target.frame.size.width > 0
            ? (w / target.frame.size.width)
            : (scale > 0 ? scale : backing);
        if (sf < 0.5)
            sf = 0.5;
        CGColorSpaceRef srcCS = CGImageGetColorSpace(image);
        NSLog(@"FastyOverlay: show image=%p %.0fx%.0f screen=%@ backing=%.2f sf=%.2f cursor=(%.0f,%.0f) mode=%s purpose=%s ox=%d oy=%d rustSf=%.2f srcCS=%@",
              image, (double)w, (double)h, NSStringFromRect(target.frame), (double)backing, (double)sf,
              (double)mouse.x, (double)mouse.y,
              mode ? mode : "area",
              (outputPath && outputPath[0]) ? "path" : "edit",
              originX, originY, scale, srcCS);

        FastyCaptureOverlayPanel *panel = [[FastyCaptureOverlayPanel alloc]
            initWithContentRect:target.frame
                      styleMask:NSWindowStyleMaskBorderless
                        backing:NSBackingStoreBuffered
                          defer:NO];
        // 由 gOverlayPanel 持有强引用；关闭走 FastyOverlayDismissPanel，不再依赖 releasedWhenClosed 自释放时机
        panel.releasedWhenClosed = NO;
        panel.delegate = nil;
        panel.opaque = YES;
        panel.backgroundColor = NSColor.blackColor;
        panel.hasShadow = NO;
        // 强制窗口用 sRGB，避免 HDR 屏上默认扩展色域上下文把内容画成黑
        if (@available(macOS 10.12, *)) {
            panel.colorSpace = [NSColorSpace sRGBColorSpace];
        }
        panel.hidesOnDeactivate = NO;
        panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
        panel.ignoresMouseEvents = NO;

        NSRect contentRect = NSMakeRect(0, 0, target.frame.size.width, target.frame.size.height);
        // 根容器（非 flipped）：底图 NSImageView + 上层透明 overlay，避免 flipped+CGContext 黑屏
        NSView *root = [[NSView alloc] initWithFrame:contentRect];
        root.wantsLayer = YES;
        root.layer.backgroundColor = NSColor.blackColor.CGColor;

        FastyCaptureOverlayView *view = [[FastyCaptureOverlayView alloc] initWithFrame:contentRect];
        view.originX = originX;
        view.originY = originY;
        view.scale = sf;
        view.screenFrame = target.frame;
        view.callback = callback;
        view.mode = mode ? [NSString stringWithUTF8String:mode] : @"area";
        view.outputPath = (outputPath && outputPath[0]) ? [NSString stringWithUTF8String:outputPath] : nil;
        view.frames = @[];
        if (framesJson && framesJson[0]) {
            NSData *data = [NSData dataWithBytes:framesJson length:strlen(framesJson)];
            id parsed = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
            if ([parsed isKindOfClass:NSArray.class])
                view.frames = parsed;
        }
        NSLog(@"FastyOverlay: mode=%@ frames=%lu", view.mode, (unsigned long)view.frames.count);
        [view setupWithImage:image];
        if (!view.cgImage || !view.displayImage) {
            NSLog(@"FastyOverlay: show aborted — no display image after setup");
            return 1;
        }

        NSImageView *bg = [[NSImageView alloc] initWithFrame:contentRect];
        bg.imageScaling = NSImageScaleAxesIndependently;
        bg.imageAlignment = NSImageAlignCenter;
        bg.image = view.displayImage;
        bg.animates = NO;
        bg.editable = NO;
        bg.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        [root addSubview:bg];
        [root addSubview:view]; // 后加在上层，接收鼠标并画遮罩

        panel.contentView = root;
        // 置顶：ScreenSaver 级，确保盖住其它 App
        panel.level = NSScreenSaverWindowLevel;

        gOverlayPanel = panel;
        [panel setFrame:target.frame display:YES];
        [panel orderFrontRegardless];
        [NSApp activateIgnoringOtherApps:YES];
        [panel makeKeyAndOrderFront:nil];
        [panel makeFirstResponder:view];
        [bg setNeedsDisplay:YES];
        [view setNeedsDisplay:YES];
        [panel displayIfNeeded];
        NSLog(@"FastyOverlay: ordered front key=%d visible=%d level=%ld frame=%@ bgImage=%@ mid check done",
              (int)panel.isKeyWindow, (int)panel.isVisible, (long)panel.level,
              NSStringFromRect(panel.frame), bg.image);
        return 0;
    } @catch (NSException *exception) {
        NSLog(@"FastyOverlay: creation failed %@ — %@", exception.name, exception.reason);
        return 1;
    }
}