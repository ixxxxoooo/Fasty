// @author ixxxxoooo
// 遮罩画布绘制校验：直接调用真实的 FastyCaptureCanvasView drawRect，断言像素。
//
// 覆盖用户可见的关键行为：
// 1) 拖拽框选中，洞口（未压暗的选区）必须实时画出来；
// 2) 标注模式下选区不压暗，且四角手柄可见；
// 3) 没有任何选区/悬停窗口时，整屏压暗。
//
// 这里刻意 `#import` 画布实现（类只在 .m 内部声明），配合 freeze/overlay/annotate
// 三个模块一起链接，跑的就是产品代码本身。
#import <AppKit/AppKit.h>
#import "screenshot-overlay-internal.h"
#import "screenshot-overlay-canvas.m"

static int gFailures = 0;
static void Check(BOOL ok, NSString *label) {
    printf("%s %s\n", ok ? "PASS" : "FAIL", label.UTF8String);
    if (!ok) gFailures++;
}

/// 棋盘底图：块效果（马赛克/模糊）与高亮叠加后像素变化才检得出来
static CGImageRef MakeCheckerImage(size_t w, size_t h) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(NULL, w, h, 8, 0, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    for (size_t y = 0; y < h; y += 2) {
        for (size_t x = 0; x < w; x += 2) {
            BOOL black = ((x / 2) + (y / 2)) % 2 == 0;
            CGContextSetRGBFillColor(ctx, black ? 0 : 1, black ? 0 : 1, black ? 0 : 1, 1);
            CGContextFillRect(ctx, CGRectMake(x, y, 2, 2));
        }
    }
    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return image;
}

/// 纯白底图（点尺寸 = 像素尺寸，便于换算）
static CGImageRef MakeWhiteImage(size_t w, size_t h) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(NULL, w, h, 8, 0, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextSetRGBFillColor(ctx, 1, 1, 1, 1);
    CGContextFillRect(ctx, CGRectMake(0, 0, w, h));
    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return image;
}

/// 把视图画进一张位图并返回（调用方释放）
static CGImageRef RenderView(NSView *view) {
    NSRect bounds = view.bounds;
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc]
        initWithBitmapDataPlanes:NULL
                      pixelsWide:(NSInteger)bounds.size.width
                      pixelsHigh:(NSInteger)bounds.size.height
                   bitsPerSample:8
                 samplesPerPixel:4
                        hasAlpha:YES
                        isPlanar:NO
                  colorSpaceName:NSDeviceRGBColorSpace
                     bytesPerRow:0
                    bitsPerPixel:0];
    NSGraphicsContext *context = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:context];
    [view drawRect:bounds];
    [NSGraphicsContext restoreGraphicsState];
    CGImageRef image = [rep CGImage];
    return CGImageRetain(image);
}

/// 读像素（返回亮度 0-255，取 G 通道即可，底图与压暗都是灰阶）
static int LumaAt(CGImageRef image, NSInteger x, NSInteger y) {
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    if (x < 0 || y < 0 || (size_t)x >= w || (size_t)y >= h) {
        return -1;
    }
    uint8_t *data = calloc(h, w * 4);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(data, w, h, 8, w * 4, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
    int luma = data[(y * w + x) * 4 + 1];
    CGContextRelease(ctx);
    free(data);
    return luma;
}

/// 区域内平均亮度：压暗后的白底 ≈140，未压暗的白底 ≈255
static CGFloat MeanLumaInRect(CGImageRef image, NSRect rect) {
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    uint8_t *data = calloc(h, w * 4);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(data, w, h, 8, w * 4, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
    long sum = 0, total = 0;
    for (NSInteger y = (NSInteger)NSMinY(rect); y < (NSInteger)NSMaxY(rect); y++) {
        for (NSInteger x = (NSInteger)NSMinX(rect); x < (NSInteger)NSMaxX(rect); x++) {
            if (x < 0 || y < 0 || (size_t)x >= w || (size_t)y >= h) continue;
            total++;
            sum += data[(y * w + x) * 4 + 1];
        }
    }
    CGContextRelease(ctx);
    free(data);
    return total > 0 ? (CGFloat)sum / (CGFloat)total : 0;
}

/// 造一个「单屏静帧」的会话与画布。`checker` 为真时用棋盘底图（效果类断言用）
static FastyCaptureCanvasView *MakeCanvas(FastyCaptureSession **outSession, BOOL checker) {
    FastyCaptureScreen *entry = [FastyCaptureScreen new];
    entry.frame = NSMakeRect(0, 0, 200, 100);
    entry.image = checker ? MakeCheckerImage(200, 100) : MakeWhiteImage(200, 100);

    FastyCaptureSession *session = [FastyCaptureSession new];
    [session.screens addObject:entry];
    session.dimsBackdrop = YES;
    session.selectionScreen = -1; // 初始还没有选区

    FastyCaptureCanvasView *canvas = [[FastyCaptureCanvasView alloc]
        initWithFrame:NSMakeRect(0, 0, 200, 100)];
    canvas.session = session;
    canvas.screenEntry = entry;
    canvas.screenIndex = 0;
    canvas.primaryHeight = 100;
    canvas.windows = @[];
    canvas.armed = YES;
    *outSession = session;
    return canvas;
}

#pragma mark - 交互辅助（模拟真实鼠标事件）

static NSEvent *MouseEvent(NSEventType type, NSPoint point) {
    return [NSEvent mouseEventWithType:type
                              location:point
                         modifierFlags:0
                             timestamp:0
                          windowNumber:0
                               context:nil
                           eventNumber:0
                            clickCount:1
                              pressure:1];
}

/// 在画布上模拟一次「按下—拖动—松开」
static void DragOnCanvas(FastyCaptureCanvasView *canvas, NSPoint from, NSPoint to, int steps) {
    [canvas mouseDown:MouseEvent(NSEventTypeLeftMouseDown, from)];
    for (int i = 1; i <= steps; i++) {
        NSPoint p = NSMakePoint(from.x + (to.x - from.x) * i / (CGFloat)steps,
                                from.y + (to.y - from.y) * i / (CGFloat)steps);
        [canvas mouseDragged:MouseEvent(NSEventTypeLeftMouseDragged, p)];
    }
    [canvas mouseUp:MouseEvent(NSEventTypeLeftMouseUp, to)];
}

/// 用某个工具画一笔，返回提交的标注（未提交返回 nil）
static FastyAnnotation *DrawWithTool(FastyCaptureCanvasView *canvas,
                                     FastyAnnotTool tool,
                                     NSPoint from,
                                     NSPoint to) {
    [FastyAnnotStyle shared].tool = tool;
    NSUInteger before = canvas.session.annotations.count;
    DragOnCanvas(canvas, from, to, 4);
    if (canvas.session.annotations.count != before + 1) {
        return nil;
    }
    return canvas.session.annotations.lastObject;
}

/// 取渲染结果里某个区域内「接近黑」的像素比例，用来判断棋盘是否被抹平 / 被着色
static CGFloat DarkRatioInRect(CGImageRef image, NSRect rect) {
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    uint8_t *data = calloc(h, w * 4);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(data, w, h, 8, w * 4, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
    int dark = 0, total = 0;
    for (NSInteger y = (NSInteger)NSMinY(rect); y < (NSInteger)NSMaxY(rect); y++) {
        for (NSInteger x = (NSInteger)NSMinX(rect); x < (NSInteger)NSMaxX(rect); x++) {
            if (x < 0 || y < 0 || (size_t)x >= w || (size_t)y >= h) continue;
            total++;
            if (data[(y * w + x) * 4 + 1] < 60) dark++;
        }
    }
    CGContextRelease(ctx);
    free(data);
    return total > 0 ? (CGFloat)dark / (CGFloat)total : 0;
}

int main(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        // 1) 拖拽框选中：洞口必须实时可见（回归：selectionScreen 以前只在松手时才写，
        //    drawRect 会因 ownsSelection 为 NO 提前 return，拖拽期间只看到压暗）
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.phase = FastyCanvasSelecting;
            canvas.anchor = NSMakePoint(20, 20);
            canvas.dragRect = NSMakeRect(20, 20, 80, 50);
            canvas.loggedDragHole = NO;
            // 按下即认领选区屏（mouseDown 里的行为）
            session.selectionScreen = 0;

            CGImageRef rendered = RenderView(canvas);
            CGFloat inside = MeanLumaInRect(rendered, NSMakeRect(50, 35, 20, 20));
            CGFloat outside = MeanLumaInRect(rendered, NSMakeRect(160, 70, 20, 20));
            Check(inside > 240, @"拖拽中：洞口内保持原图亮度（选框实时可见）");
            Check(outside > 110 && outside < 190, @"拖拽中：洞口外被压暗");
            Check(inside - outside > 80, @"拖拽中：洞口与压暗区对比明显");
            CGImageRelease(rendered);
        }

        // 2) 两条不变式：
        //    (a) 拖拽洞口不依赖「选区归属」——归属判断以前把整段绘制拦掉了，选框才看不见；
        //    (b) 标注阶段的选区来自会话，多屏时非选区屏必须不画洞口（归属判断在这里是对的）。
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.phase = FastyCanvasSelecting;
            canvas.dragRect = NSMakeRect(20, 20, 80, 50);
            session.selectionScreen = -1; // 拖拽期间归属尚未确定，洞口也必须照画

            CGImageRef rendered = RenderView(canvas);
            Check(MeanLumaInRect(rendered, NSMakeRect(50, 35, 20, 20)) > 240,
                  @"回归对照：拖拽洞口不依赖选区归属（曾因归属判断整段被拦）");
            CGImageRelease(rendered);
        }
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.annotating = YES;
            canvas.phase = FastyCanvasIdle;
            session.selection = NSMakeRect(20, 20, 80, 50);
            session.selectionScreen = 1; // 选区在别的屏上

            CGImageRef rendered = RenderView(canvas);
            Check(MeanLumaInRect(rendered, NSMakeRect(50, 35, 20, 20)) < 200,
                  @"多屏：标注阶段非选区屏不画洞口（整屏压暗）");
            CGImageRelease(rendered);
        }

        // 3) 标注模式：选区不压暗，且角上手柄可见（手柄是白色方块，比底图更白不可判，
        //    这里只断言选区内外亮度差）
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            session.selection = NSMakeRect(20, 20, 80, 50);
            session.selectionScreen = 0;
            canvas.annotating = YES;
            canvas.phase = FastyCanvasIdle;

            CGImageRef rendered = RenderView(canvas);
            Check(MeanLumaInRect(rendered, NSMakeRect(50, 35, 20, 20)) > 240,
                  @"标注模式：选区保持原图亮度");
            Check(MeanLumaInRect(rendered, NSMakeRect(160, 70, 20, 20)) < 200,
                  @"标注模式：选区外压暗");
            CGImageRelease(rendered);
        }

        // 4) 什么都没有：整屏压暗
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.phase = FastyCanvasIdle;
            CGImageRef rendered = RenderView(canvas);
            Check(MeanLumaInRect(rendered, NSMakeRect(90, 40, 20, 20)) < 200,
                  @"无选区无悬停：整屏压暗");
            CGImageRelease(rendered);
        }

        // ── 交互层：模拟真实鼠标事件走一遍每个工具 ──
        // 5) 初始框选 → 提交后进入标注，且选区就是拖出来的矩形
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            DragOnCanvas(canvas, NSMakePoint(30, 20), NSMakePoint(150, 80), 4);
            Check(canvas.annotating, @"框选松手后进入原地标注");
            Check(NSEqualRects(session.selection, NSMakeRect(30, 20, 120, 60)),
                  @"选区等于拖拽矩形");
        }

        // 6) 每个工具都要真的产出标注（马赛克/模糊此前草稿没几何，直接丢弃）
        {
            enum { ShapeRect, ShapeStroke, ShapeSegment };
            struct { FastyAnnotTool tool; NSString *name; int shape; } tools[] = {
                { FastyAnnotToolRectangle, @"矩形", ShapeRect },
                { FastyAnnotToolEllipse, @"椭圆", ShapeRect },
                { FastyAnnotToolPixelate, @"马赛克", ShapeRect },
                { FastyAnnotToolBlur, @"模糊", ShapeRect },
                { FastyAnnotToolPen, @"画笔", ShapeStroke },
                { FastyAnnotToolHighlight, @"荧光笔", ShapeStroke },
                { FastyAnnotToolEraser, @"橡皮", ShapeStroke },
                { FastyAnnotToolArrow, @"箭头", ShapeSegment },
                { FastyAnnotToolLine, @"直线", ShapeSegment },
            };
            for (unsigned i = 0; i < sizeof(tools) / sizeof(tools[0]); i++) {
                FastyCaptureSession *session = nil;
                FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
                canvas.annotating = YES;
                session.selection = NSMakeRect(20, 15, 160, 70);
                session.selectionScreen = 0;
                FastyAnnotation *annotation = DrawWithTool(canvas, tools[i].tool,
                                                           NSMakePoint(50, 40), NSMakePoint(120, 65));
                NSString *label = [NSString stringWithFormat:@"工具「%@」产出标注", tools[i].name];
                if (!annotation) {
                    Check(NO, [label stringByAppendingString:@"（未提交！）"]);
                    continue;
                }
                switch (tools[i].shape) {
                    case ShapeStroke:
                        Check(annotation.points.count >= 2,
                              [label stringByAppendingString:@"（笔迹点足够）"]);
                        break;
                    case ShapeSegment:
                        Check(hypot(annotation.end.x - annotation.start.x,
                                    annotation.end.y - annotation.start.y) > 1,
                              [label stringByAppendingString:@"（起止点有效）"]);
                        break;
                    default:
                        Check(annotation.rect.size.width > 1 && annotation.rect.size.height > 1,
                              [label stringByAppendingString:@"（矩形有效）"]);
                        break;
                }
            }
        }

        // 7) 高亮 / 马赛克 / 模糊：渲染出来的像素必须真的变化
        {
            struct { FastyAnnotTool tool; NSString *name; } effects[] = {
                { FastyAnnotToolHighlight, @"荧光笔" },
                { FastyAnnotToolPixelate, @"马赛克" },
                { FastyAnnotToolBlur, @"模糊" },
            };
            for (unsigned i = 0; i < sizeof(effects) / sizeof(effects[0]); i++) {
                FastyCaptureSession *session = nil;
                FastyCaptureCanvasView *canvas = MakeCanvas(&session, YES);
                canvas.annotating = YES;
                session.selection = NSMakeRect(20, 15, 160, 70);
                session.selectionScreen = 0;

                CGImageRef before = RenderView(canvas);
                CGFloat darkBefore = DarkRatioInRect(before, NSMakeRect(55, 45, 60, 25));
                CGImageRelease(before);

                FastyAnnotation *annotation = DrawWithTool(canvas, effects[i].tool,
                                                           NSMakePoint(50, 40), NSMakePoint(120, 65));
                (void)annotation;
                [canvas refreshPreview];
                CGImageRef after = RenderView(canvas);
                CGFloat darkAfter = DarkRatioInRect(after, NSMakeRect(55, 45, 60, 25));
                CGImageRelease(after);

                NSString *label = [NSString stringWithFormat:@"工具「%@」像素真的变了", effects[i].name];
                Check(fabs(darkBefore - darkAfter) > 0.05,
                      [label stringByAppendingFormat:@"（黑像素占比 %.2f → %.2f）", darkBefore, darkAfter]);
            }
        }

        // 8) 单击类工具：序号直接落点，文字弹出输入框
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.annotating = YES;
            session.selection = NSMakeRect(20, 15, 160, 70);
            session.selectionScreen = 0;
            [FastyAnnotStyle shared].tool = FastyAnnotToolCounter;
            [canvas mouseDown:MouseEvent(NSEventTypeLeftMouseDown, NSMakePoint(80, 50))];
            Check(session.annotations.count == 1 && session.annotations.lastObject.counterValue == 1,
                  @"序号工具：单击落下一个序号");

            [FastyAnnotStyle shared].tool = FastyAnnotToolText;
            [canvas mouseDown:MouseEvent(NSEventTypeLeftMouseDown, NSMakePoint(60, 50))];
            Check(canvas.textField != nil, @"文字工具：单击弹出输入框");
        }

        // 9) 窗口截图：鼠标悬停必须高亮出洞口（此前被 ownsSelection 前置判断拦掉）
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            FastyWindowHit *hit = [FastyWindowHit new];
            hit.ownerName = @"UnitTestWindow";
            hit.cgFrame = CGRectMake(40, 30, 100, 60); // CG 坐标（原点左上）
            canvas.windows = @[hit];
            canvas.primaryHeight = 100;
            [canvas mouseMoved:MouseEvent(NSEventTypeMouseMoved, NSMakePoint(80, 60))];
            Check(canvas.hoverWindow != nil, @"窗口模式：悬停命中窗口");

            CGImageRef rendered = RenderView(canvas);
            // CG(40,30,100,60) → Cocoa(40, 100-30-60=10, 100, 60)：窗口内中心 ≈ (90,40)
            CGFloat inside = MeanLumaInRect(rendered, NSMakeRect(80, 30, 20, 20));
            CGFloat outside = MeanLumaInRect(rendered, NSMakeRect(5, 80, 20, 15));
            Check(inside > 240, @"窗口模式：悬停窗口内不做压暗（高亮洞口可见）");
            Check(outside > 110 && outside < 190, @"窗口模式：窗口外保持压暗");
            CGImageRelease(rendered);
        }

        // 10) 二次调整：任何工具下拖手柄都能改选区尺寸；选择工具下拖内部能平移选区
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.annotating = YES;
            session.selection = NSMakeRect(40, 30, 100, 50);
            session.selectionScreen = 0;

            [FastyAnnotStyle shared].tool = FastyAnnotToolRectangle;
            NSRect before = session.selection;
            // 右下角手柄 (140,30) → 拖到 (170,20)
            DragOnCanvas(canvas, NSMakePoint(140, 30), NSMakePoint(170, 20), 3);
            Check(session.selection.size.width > before.size.width,
                  @"二次调整：矩形工具下拖手柄也能放大选区");
            Check(session.annotations.count == 0,
                  @"二次调整：拖手柄不会被当成画矩形");

            [FastyAnnotStyle shared].tool = FastyAnnotToolNone;
            before = session.selection;
            DragOnCanvas(canvas, NSMakePoint(NSMidX(before), NSMidY(before)),
                         NSMakePoint(NSMidX(before) - 10, NSMidY(before) - 5), 3);
            Check(NSEqualRects(session.selection,
                               NSMakeRect(before.origin.x - 10, before.origin.y - 5,
                                          before.size.width, before.size.height)),
                  @"二次调整：选择工具下拖内部平移选区");
        }

        // 11) 鼠标缩放：显示被放大、光标锚点不跑、坐标换算正确、倍率有上下限
        {
            FastyCaptureSession *session = nil;
            FastyCaptureCanvasView *canvas = MakeCanvas(&session, NO);
            canvas.annotating = YES;
            canvas.phase = FastyCanvasIdle;
            session.selection = NSMakeRect(20, 20, 80, 50);
            session.selectionScreen = 0;

            // 未缩放时，选区外是压暗的
            CGImageRef before = RenderView(canvas);
            CGFloat dimmedBefore = MeanLumaInRect(before, NSMakeRect(6, 84, 8, 8));
            CGImageRelease(before);
            Check(dimmedBefore < 200, @"缩放前：选区外为压暗");

            // 以光标 (90,40) 为锚点放大到 2x（刻意避开四角/四边手柄的命中范围）
            NSPoint anchor = NSMakePoint(90, 40);
            NSPoint baseBefore = [canvas basePointFromLocal:anchor];
            [canvas zoomBy:2.0 atLocal:anchor];
            Check(fabs(canvas.zoom - 2.0) < 0.001, @"缩放：倍率生效");
            NSPoint baseAfter = [canvas basePointFromLocal:anchor];
            Check(fabs(baseBefore.x - baseAfter.x) < 0.6 && fabs(baseBefore.y - baseAfter.y) < 0.6,
                  @"缩放：光标下的内容保持不动（锚点不跑）");

            CGImageRef after = RenderView(canvas);
            Check(MeanLumaInRect(after, NSMakeRect(6, 84, 8, 8)) > 240,
                  @"缩放后：原本压暗的位置进入显示区（确实放大了）");
            CGImageRelease(after);

            // 放大状态下落笔：坐标必须换算回选区本地坐标
            [FastyAnnotStyle shared].tool = FastyAnnotToolCounter;
            [canvas mouseDown:MouseEvent(NSEventTypeLeftMouseDown, anchor)];
            FastyAnnotation *counter = session.annotations.lastObject;
            Check(counter != nil && fabs(NSMidX(counter.rect) - baseBefore.x) < 1.5
                      && fabs(NSMidY(counter.rect) - baseBefore.y) < 1.5,
                  @"缩放：放大状态下落笔位置换算正确");

            // 上下限与复位
            [canvas zoomBy:50.0 atLocal:anchor];
            Check(fabs(canvas.zoom - 8.0) < 0.001, @"缩放：上限 8x");
            [canvas zoomBy:0.001 atLocal:anchor];
            Check(fabs(canvas.zoom - 1.0) < 0.001, @"缩放：下限 1:1（不缩小）");
        }

        // 12) 工具栏布局：二级菜单必须在主工具栏**下面**（AppKit 原点在左下 → y 更小）
        {
            FastyInlineToolbar *toolbar = [[FastyInlineToolbar alloc] initWithScreen:NSScreen.mainScreen];
            NSPanel *panel = (NSPanel *)[toolbar valueForKey:@"panel"];
            panel.alphaValue = 0; // 校验期间别在屏幕上闪一下
            [FastyAnnotStyle shared].tool = FastyAnnotToolRectangle;
            [toolbar showAnchoredTo:NSMakeRect(200, 200, 300, 200)];

            NSView *card = panel.contentView;
            NSSlider *slider = nil;
            NSButton *toolButton = nil;
            for (NSView *view in card.subviews) {
                if (!slider && [view isKindOfClass:[NSSlider class]]) {
                    slider = (NSSlider *)view;
                }
                if (!toolButton && [view isKindOfClass:NSClassFromString(@"FastyToolButton")]) {
                    toolButton = (NSButton *)view;
                }
            }
            Check(slider != nil && toolButton != nil, @"工具栏：矩形工具展开出二级选项");
            Check(slider != nil && toolButton != nil
                      && NSMinY(slider.frame) < NSMinY(toolButton.frame),
                  @"工具栏：二级菜单在主工具栏下面");
            [toolbar hide];
        }

        printf("\n%s failures=%d\n", gFailures == 0 ? "ALL PASS" : "HAS FAILURES", gFailures);
        return gFailures == 0 ? 0 : 1;
    }
}
