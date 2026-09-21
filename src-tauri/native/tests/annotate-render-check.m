// @author ixxxxoooo
// 原生标注渲染 / 会话裁剪的行为校验：`pnpm native-check` 运行。
//
// 覆盖：矩形（描边 / 填充）、箭头、马赛克、画笔 + 橡皮、聚光灯、文字、序号、
// 透明标注预览层、会话选区裁剪（含越界）、交付后的会话收缩。
// 渲染器改动后必须保持全绿：这里断言的是用户看得见的结果（像素），不是实现细节。
#import <AppKit/AppKit.h>
#import "screenshot-annotate.h"
#import "screenshot-overlay-internal.h"

static int gFailures = 0;
static void Check(BOOL ok, NSString *label) {
    printf("%s %s\n", ok ? "PASS" : "FAIL", label.UTF8String);
    if (!ok) gFailures++;
}

/// 生成一张纯色底图
static CGImageRef MakeImage(size_t w, size_t h, uint8_t r, uint8_t g, uint8_t b) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(NULL, w, h, 8, 0, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextSetRGBFillColor(ctx, r / 255.0, g / 255.0, b / 255.0, 1.0);
    CGContextFillRect(ctx, CGRectMake(0, 0, w, h));
    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return image;
}

/// 读某点像素（BGRA，小端内存序）
static void ReadPixel(CGImageRef image, size_t x, size_t y, uint8_t out[4]) {
    size_t w = CGImageGetWidth(image), h = CGImageGetHeight(image);
    uint8_t *data = calloc(h, w * 4);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(data, w, h, 8, w * 4, space,
        kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), image);
    memcpy(out, data + (y * w + x) * 4, 4);
    CGContextRelease(ctx);
    free(data);
}

int main(void) {
    @autoreleasepool {
        CGSize points = CGSizeMake(200, 100);
        CGSize pixels = CGSizeMake(400, 200); // 2x backing
        CGImageRef base = MakeImage(400, 200, 255, 255, 255);

        // 1) 矩形：红色描边应落在框线上，框内保持白
        FastyAnnotation *rect = [FastyAnnotation new];
        rect.tool = FastyAnnotToolRectangle;
        rect.rect = NSMakeRect(20, 20, 100, 60);
        rect.color = [NSColor colorWithSRGBRed:1 green:0 blue:0 alpha:1];
        rect.lineWidth = 4;

        CGImageRef out = FastyAnnotRender(base, @[rect], points, pixels, YES);
        Check(out != NULL, @"矩形：渲染返回非空");
        uint8_t px[4] = {0};
        ReadPixel(out, 44, 100, px);         // 左框线（框线经 lineWidth/2 内缩后落在 42~46px）
        Check(px[2] > 180 && px[1] < 90, @"矩形：框线画上了红色");
        ReadPixel(out, 200, 100, px);        // 框内中心
        Check(px[1] > 240 && px[2] > 240, @"矩形：框内未被填充");
        CGImageRelease(out);

        // 2) 填充模式：实心填充应改变框内像素
        rect.fill = FastyShapeFillSolid;
        out = FastyAnnotRender(base, @[rect], points, pixels, YES);
        ReadPixel(out, 200, 100, px);
        Check(px[2] > 180 && px[1] < 90, @"矩形：实心填充生效");
        CGImageRelease(out);
        rect.fill = FastyShapeFillNone;

        // 3) 箭头：终点头部应有红色
        FastyAnnotation *arrow = [FastyAnnotation new];
        arrow.tool = FastyAnnotToolArrow;
        arrow.start = NSMakePoint(20, 20);
        arrow.end = NSMakePoint(160, 80);
        arrow.color = [NSColor colorWithSRGBRed:1 green:0 blue:0 alpha:1];
        arrow.lineWidth = 4;
        out = FastyAnnotRender(base, @[arrow], points, pixels, YES);
        ReadPixel(out, 310, 40, px);  // 接近终点 (160,80) → 像素 (320,40)
        Check(px[2] > 150 && px[1] < 120, @"箭头：箭头头部着色");
        CGImageRelease(out);

        // 4) 马赛克：棋盘底图上区域应被抹平
        CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
        CGContextRef ctx = CGBitmapContextCreate(NULL, 400, 200, 8, 0, space,
            kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
        CGColorSpaceRelease(space);
        for (int y = 0; y < 200; y += 2) {
            for (int x = 0; x < 400; x += 2) {
                BOOL black = ((x / 2) + (y / 2)) % 2 == 0;
                CGContextSetRGBFillColor(ctx, black ? 0 : 1, black ? 0 : 1, black ? 0 : 1, 1);
                CGContextFillRect(ctx, CGRectMake(x, y, 2, 2));
            }
        }
        CGImageRef checker = CGBitmapContextCreateImage(ctx);
        CGContextRelease(ctx);
        FastyAnnotation *mosaic = [FastyAnnotation new];
        mosaic.tool = FastyAnnotToolPixelate;
        mosaic.rect = NSMakeRect(40, 20, 80, 60);
        mosaic.aux = 12;
        out = FastyAnnotRender(checker, @[mosaic], points, pixels, YES);
        // 区域中心取一块 8x8 像素，抹平后不该还是纯黑白棋盘（方差应显著变小）
        int darkCount = 0;
        for (int y = 90; y < 98; y++) {
            for (int x = 160; x < 168; x++) {
                ReadPixel(out, x, y, px);
                if (px[1] < 60) darkCount++;
            }
        }
        Check(darkCount < 20, @"马赛克：区域被抹平（棋盘黑块减少）");
        ReadPixel(out, 20, 20, px); // 区域外仍是原棋盘
        Check(px[1] < 60 || px[1] > 240, @"马赛克：区域外保持原样");
        CGImageRelease(out);

        // 4b) 模糊：棋盘区域应被抹匀（对比度大幅下降）
        FastyAnnotation *blur = [FastyAnnotation new];
        blur.tool = FastyAnnotToolBlur;
        blur.rect = NSMakeRect(40, 20, 80, 60);
        blur.aux = 10;
        out = FastyAnnotRender(checker, @[blur], points, pixels, YES);
        int blurDark = 0;
        int blurLight = 0;
        for (int y = 60; y < 140; y++) {
            for (int x = 80; x < 240; x++) {
                ReadPixel(out, x, y, px);
                if (px[1] < 60) blurDark++;
                if (px[1] > 200) blurLight++;
            }
        }
        Check(blurDark + blurLight < 200, @"模糊：区域被抹匀（极端明暗像素大幅减少）");
        ReadPixel(out, 20, 20, px);
        Check(px[1] < 60 || px[1] > 240, @"模糊：区域外保持原样");
        CGImageRelease(out);

        // 4c) 块效果取样与预览分辨率无关：同一底图在预览尺寸与全尺寸下，
        //     马赛克区域的均色应一致（回归：曾按输出比例而非底图比例取样）
        FastyAnnotation *mosaicCompare = [FastyAnnotation new];
        mosaicCompare.tool = FastyAnnotToolPixelate;
        mosaicCompare.rect = NSMakeRect(40, 20, 80, 60);
        mosaicCompare.aux = 12;
        CGImageRef full = FastyAnnotRender(checker, @[mosaicCompare], points, pixels, YES);
        CGImageRef preview = FastyAnnotRender(checker, @[mosaicCompare], points,
                                              CGSizeMake(200, 100), YES);
        long fullSum = 0;
        long previewSum = 0;
        for (int y = 90; y < 110; y++) {
            for (int x = 160; x < 200; x++) {
                ReadPixel(full, x, y, px);
                fullSum += px[1];
                ReadPixel(preview, x / 2, y / 2, px);
                previewSum += px[1];
            }
        }
        long diff = labs(fullSum - previewSum) / 800;
        Check(diff < 40, @"马赛克：取样与输出分辨率无关（预览与全尺寸均色一致）");
        CGImageRelease(full);
        CGImageRelease(preview);

        // 5) 橡皮：笔迹处还原底图
        FastyAnnotation *pen = [FastyAnnotation new];
        pen.tool = FastyAnnotToolPen;
        pen.points = @[[NSValue valueWithPoint:NSMakePoint(10, 50)],
                       [NSValue valueWithPoint:NSMakePoint(190, 50)]];
        pen.color = [NSColor colorWithSRGBRed:1 green:0 blue:0 alpha:1];
        pen.lineWidth = 20;
        FastyAnnotation *eraser = [FastyAnnotation new];
        eraser.tool = FastyAnnotToolEraser;
        eraser.aux = 30;
        eraser.points = @[[NSValue valueWithPoint:NSMakePoint(100, 50)],
                          [NSValue valueWithPoint:NSMakePoint(100, 51)]];
        out = FastyAnnotRender(base, @[pen, eraser], points, pixels, YES);
        ReadPixel(out, 40, 100, px);
        Check(px[2] > 180 && px[1] < 90, @"画笔：笔迹着色");
        ReadPixel(out, 200, 100, px);
        Check(px[1] > 240 && px[2] > 240, @"橡皮：笔迹处还原为底图白");
        CGImageRelease(out);

        // 6) 聚光灯：框外压暗、框内保持
        FastyAnnotation *spot = [FastyAnnotation new];
        spot.tool = FastyAnnotToolSpotlight;
        spot.rect = NSMakeRect(40, 20, 80, 60);
        out = FastyAnnotRender(base, @[spot], points, pixels, YES);
        ReadPixel(out, 200, 100, px);
        Check(px[1] > 240, @"聚光灯：框内保持明亮");
        ReadPixel(out, 20, 20, px);
        Check(px[1] < 200, @"聚光灯：框外被压暗");
        CGImageRelease(out);

        // 7) 文字与序号：应在画布上留下深色像素
        FastyAnnotation *text = [FastyAnnotation new];
        text.tool = FastyAnnotToolText;
        text.text = @"Hello";
        text.fontSize = 24;
        text.color = [NSColor colorWithSRGBRed:0 green:0 blue:0 alpha:1];
        text.rect = NSMakeRect(20, 40, 100, 30);
        FastyAnnotation *counter = [FastyAnnotation new];
        counter.tool = FastyAnnotToolCounter;
        counter.counterValue = 3;
        counter.rect = NSMakeRect(150, 30, 0, 0);
        counter.color = [NSColor colorWithSRGBRed:1 green:0 blue:0 alpha:1];
        counter.lineWidth = 4;
        out = FastyAnnotRender(base, @[text, counter], points, pixels, YES);
        int dark = 0;
        for (int y = 60; y < 130; y++) {
            for (int x = 40; x < 240; x++) {
                ReadPixel(out, x, y, px);
                if (px[1] < 128) dark++;
            }
        }
        Check(dark > 20, @"文字：留下字形像素");
        ReadPixel(out, 300, 140, px);
        Check(px[2] > 150 && px[1] < 120, @"序号：气泡着色");
        CGImageRelease(out);

        // 8) 透明底标注层（预览用）：非标注区域应完全透明
        out = FastyAnnotRender(base, @[rect], points, pixels, NO);
        ReadPixel(out, 200, 100, px);
        Check(px[0] == 0, @"预览层：非标注区域透明");
        ReadPixel(out, 44, 100, px);
        Check(px[2] > 180, @"预览层：标注区域着色");
        CGImageRelease(out);

        // 9) 会话裁剪：选区只取对应区域，且像素比例正确
        FastyCaptureScreen *entry = [FastyCaptureScreen new];
        entry.frame = NSMakeRect(100, 200, 200, 100); // Cocoa 点
        entry.image = MakeImage(400, 200, 10, 20, 30); // 2x backing
        FastyCaptureSession *session = [FastyCaptureSession new];
        [session.screens addObject:entry];
        session.selectionScreen = 0;
        session.selection = NSMakeRect(150, 250, 100, 50);
        CGImageRef cropped = [session baseImage];
        Check(cropped != NULL, @"会话：选区底图裁剪成功");
        Check(CGImageGetWidth(cropped) == 200 && CGImageGetHeight(cropped) == 100,
              @"会话：底图尺寸按 backing 比例（100x50 点 → 200x100 像素）");
        if (cropped) CGImageRelease(cropped);

        // 选区部分越界时应被裁到图像范围内
        session.selection = NSMakeRect(250, 250, 100, 50); // 只覆盖右侧 50x50 点
        cropped = [session baseImage];
        Check(cropped != NULL, @"会话：部分越界选区可裁剪");
        Check(cropped && CGImageGetWidth(cropped) == 100 && CGImageGetHeight(cropped) == 100,
              @"会话：部分越界选区被裁到图像内");
        if (cropped) CGImageRelease(cropped);
        // 选区完全在图像外时应返回空
        session.selection = NSMakeRect(-500, -500, 100, 50);
        cropped = [session baseImage];
        Check(cropped == NULL, @"会话：完全越界选区返回空底图");
        if (cropped) CGImageRelease(cropped);

        // 10) 会话收缩：交付后只留一张成图，标注清空
        CGImageRef composed = MakeImage(200, 100, 1, 2, 3);
        FastyShrinkSessionToImage(session, composed);
        CGImageRelease(composed);
        Check(session.screens.count == 1, @"会话收缩：只剩一张成图");
        Check(session.annotations.count == 0, @"会话收缩：标注已清空");
        Check(session.restored && session.allowsCrop, @"会话收缩：转为「已有图片」语义");
        Check(NSEqualRects(session.selection, session.screens.firstObject.frame),
              @"会话收缩：选区对齐成图矩形");

        CGImageRelease(base);
        CGImageRelease(checker);
        printf("\n%s failures=%d\n", gFailures == 0 ? "ALL PASS" : "HAS FAILURES", gFailures);
        return gFailures == 0 ? 0 : 1;
    }
}
