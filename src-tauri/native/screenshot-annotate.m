// @author ixxxxoooo
// 原地标注：标注渲染（矩形/椭圆/箭头/直线/画笔/荧光笔/聚光灯/马赛克/模糊/文字/序号/橡皮/裁剪）
// 与悬浮工具栏（主栏 + 二级选项栏）。交互与工具集对齐 jietu Overlay/InlineAnnotationToolbar。
#import "screenshot-annotate.h"

static const CGFloat kFastyToolbarButton = 30.0;
static const CGFloat kFastyToolbarSpacing = 4.0;
static const CGFloat kFastyToolbarPadX = 10.0;
static const CGFloat kFastyToolbarPadY = 8.0;
static const CGFloat kFastyToolbarGap = 8.0;      // 工具栏与选区之间的空隙
static const CGFloat kFastyToolbarRadius = 10.0;
static const CGFloat kFastySwatchSize = 16.0;
static const CGFloat kFastySliderWidth = 96.0;
static const CGFloat kFastyGlyphButton = 26.0;
static const CGFloat kFastyToolbarOptionsGap = 6.0;   // 主栏与二级栏之间的间距
static const CGFloat kFastyCounterRadius = 12.0;
static const CGFloat kFastyMinMeaningful = 1.5;
/// 马赛克 / 模糊的处理分辨率上限（像素）：区域再大也先降到这里
static const CGFloat __unused kFastyBlockEffectMaxPixels = 1400.0;

/// 动作按钮 tag 段（与工具 tag 分离，避免误判）。
typedef NS_ENUM(NSInteger, FastyActionTag) {
    FastyActionUndo = 101,
    FastyActionRedo = 102,
    FastyActionSave = 103,
    FastyActionPin = 104,
    FastyActionCancel = 105,
    FastyActionConfirm = 106,
    FastyActionCropApply = 107,
    FastyActionCropCancel = 108,
};

#pragma mark - 文案

static NSDictionary<NSString *, NSString *> *gAnnotLabels = nil;

void FastySetAnnotLabels(NSDictionary<NSString *, NSString *> *labels) {
    gAnnotLabels = [labels copy];
}

NSString *FastyAnnotLabel(NSString *key, NSString *fallback) {
    NSString *value = gAnnotLabels[key];
    return value.length ? value : fallback;
}

#pragma mark - 颜色

static NSColor *FastyColorFromHex(uint32_t rgb, CGFloat alpha) {
    return [NSColor colorWithSRGBRed:((rgb >> 16) & 0xFF) / 255.0
                               green:((rgb >> 8) & 0xFF) / 255.0
                                blue:(rgb & 0xFF) / 255.0
                               alpha:alpha];
}

/// 工具栏色板（对齐 jietu 常用色 + 黑白）。
static NSArray<NSColor *> *FastyPaletteColors(void) {
    static NSArray<NSColor *> *colors = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        colors = @[
            FastyColorFromHex(0xFF3B30, 1.0), // 红
            FastyColorFromHex(0xFFCC00, 1.0), // 黄
            FastyColorFromHex(0x34C759, 1.0), // 绿
            FastyColorFromHex(0x0A84FF, 1.0), // 蓝
            FastyColorFromHex(0xAF52DE, 1.0), // 紫
            FastyColorFromHex(0x111111, 1.0), // 近黑
            FastyColorFromHex(0xFFFFFF, 1.0), // 白
        ];
    });
    return colors;
}

static BOOL FastyColorEquals(NSColor *a, NSColor *b) {
    if (a == b) {
        return YES;
    }
    if (!a || !b) {
        return NO;
    }
    NSColor *ca = [a colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    NSColor *cb = [b colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    if (!ca || !cb) {
        return NO;
    }
    return fabs(ca.redComponent - cb.redComponent) < 0.01
        && fabs(ca.greenComponent - cb.greenComponent) < 0.01
        && fabs(ca.blueComponent - cb.blueComponent) < 0.01;
}

#pragma mark - 标注对象

@implementation FastyAnnotation

- (instancetype)init {
    self = [super init];
    if (self) {
        _color = FastyPaletteColors()[0];
        _lineWidth = 4.0;
        _fontSize = 20.0;
        _aux = 12.0;
        _points = @[];
        _arrowStyle = FastyArrowStyleTapered;
        _fill = FastyShapeFillNone;
        _counterValue = 1;
    }
    return self;
}

- (BOOL)isMeaningful {
    switch (self.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
            return self.rect.size.width >= kFastyMinMeaningful
                || self.rect.size.height >= kFastyMinMeaningful;
        case FastyAnnotToolArrow:
        case FastyAnnotToolLine:
            return hypot(self.end.x - self.start.x, self.end.y - self.start.y) >= 2.0;
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight:
        case FastyAnnotToolEraser:
            return self.points.count >= 1;
        case FastyAnnotToolText:
            return self.text.length > 0;
        case FastyAnnotToolCounter:
            return YES;
        case FastyAnnotToolNone:
        default:
            return NO;
    }
}

- (FastyAnnotation *)copyAnnotation {
    FastyAnnotation *copy = [FastyAnnotation new];
    copy.tool = self.tool;
    copy.rect = self.rect;
    copy.start = self.start;
    copy.end = self.end;
    copy.points = [self.points copy];
    copy.text = self.text;
    copy.fontSize = self.fontSize;
    copy.counterValue = self.counterValue;
    copy.aux = self.aux;
    copy.color = self.color;
    copy.lineWidth = self.lineWidth;
    copy.fill = self.fill;
    copy.arrowStyle = self.arrowStyle;
    copy.roundedCorner = self.roundedCorner;
    copy.textStroke = self.textStroke;
    return copy;
}

#pragma mark 几何与命中测试

static CGFloat FastyDistanceToSegment(NSPoint p, NSPoint a, NSPoint b) {
    CGFloat dx = b.x - a.x;
    CGFloat dy = b.y - a.y;
    CGFloat lenSq = dx * dx + dy * dy;
    if (lenSq < 0.0001) {
        return hypot(p.x - a.x, p.y - a.y);
    }
    CGFloat t = MAX(0.0, MIN(1.0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    CGFloat projX = a.x + t * dx;
    CGFloat projY = a.y + t * dy;
    return hypot(p.x - projX, p.y - projY);
}

static CGFloat FastyDistanceToRectBorder(NSPoint p, NSRect rect) {
    NSPoint p1 = rect.origin;
    NSPoint p2 = NSMakePoint(NSMaxX(rect), NSMinY(rect));
    NSPoint p3 = NSMakePoint(NSMaxX(rect), NSMaxY(rect));
    NSPoint p4 = NSMakePoint(NSMinX(rect), NSMaxY(rect));
    CGFloat d1 = FastyDistanceToSegment(p, p1, p2);
    CGFloat d2 = FastyDistanceToSegment(p, p2, p3);
    CGFloat d3 = FastyDistanceToSegment(p, p3, p4);
    CGFloat d4 = FastyDistanceToSegment(p, p4, p1);
    return MIN(MIN(d1, d2), MIN(d3, d4));
}

static CGFloat FastyDistanceToEllipseBorder(NSPoint p, NSRect rect) {
    CGFloat rx = rect.size.width / 2.0;
    CGFloat ry = rect.size.height / 2.0;
    if (rx < 0.001 || ry < 0.001) {
        return 9999.0;
    }
    CGFloat cx = NSMidX(rect);
    CGFloat cy = NSMidY(rect);
    CGFloat dx = p.x - cx;
    CGFloat dy = p.y - cy;
    CGFloat angle = atan2(dy, dx);
    CGFloat ex = cx + rx * cos(angle);
    CGFloat ey = cy + ry * sin(angle);
    return hypot(p.x - ex, p.y - ey);
}

static CGFloat FastyDistanceToPolyline(NSPoint p, NSArray<NSValue *> *points) {
    if (points.count == 0) {
        return 9999.0;
    }
    if (points.count == 1) {
        NSPoint pt = points.firstObject.pointValue;
        return hypot(p.x - pt.x, p.y - pt.y);
    }
    CGFloat minD = 9999.0;
    for (NSUInteger i = 0; i + 1 < points.count; i++) {
        CGFloat d = FastyDistanceToSegment(p, points[i].pointValue, points[i + 1].pointValue);
        if (d < minD) {
            minD = d;
        }
    }
    return minD;
}

- (NSRect)bounds {
    switch (self.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
        case FastyAnnotToolText:
            return self.rect;
        case FastyAnnotToolArrow:
        case FastyAnnotToolLine: {
            CGFloat minX = MIN(self.start.x, self.end.x);
            CGFloat minY = MIN(self.start.y, self.end.y);
            CGFloat maxX = MAX(self.start.x, self.end.x);
            CGFloat maxY = MAX(self.start.y, self.end.y);
            return NSMakeRect(minX, minY, MAX(1.0, maxX - minX), MAX(1.0, maxY - minY));
        }
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight:
        case FastyAnnotToolEraser: {
            if (!self.points.count) {
                return NSZeroRect;
            }
            NSPoint first = self.points.firstObject.pointValue;
            CGFloat minX = first.x, minY = first.y, maxX = first.x, maxY = first.y;
            for (NSValue *val in self.points) {
                NSPoint pt = val.pointValue;
                if (pt.x < minX) minX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y > maxY) maxY = pt.y;
            }
            CGFloat inset = self.tool == FastyAnnotToolHighlight ? (self.lineWidth / 2.0) : 2.0;
            return NSMakeRect(minX - inset, minY - inset, (maxX - minX) + inset * 2.0, (maxY - minY) + inset * 2.0);
        }
        case FastyAnnotToolCounter:
            return NSMakeRect(self.rect.origin.x - kFastyCounterRadius,
                              self.rect.origin.y - kFastyCounterRadius,
                              kFastyCounterRadius * 2.0,
                              kFastyCounterRadius * 2.0);
        case FastyAnnotToolNone:
        default:
            return NSZeroRect;
    }
}

- (BOOL)containsPoint:(NSPoint)p tolerance:(CGFloat)tolerance {
    switch (self.tool) {
        case FastyAnnotToolRectangle: {
            if (self.fill == FastyShapeFillSolid || self.fill == FastyShapeFillTranslucent) {
                return NSPointInRect(p, NSInsetRect(self.rect, -tolerance, -tolerance));
            }
            return FastyDistanceToRectBorder(p, self.rect) <= MAX(tolerance, self.lineWidth / 2.0);
        }
        case FastyAnnotToolEllipse: {
            CGFloat rx = self.rect.size.width / 2.0 + tolerance;
            CGFloat ry = self.rect.size.height / 2.0 + tolerance;
            if (rx <= 0 || ry <= 0) {
                return NO;
            }
            CGFloat cx = NSMidX(self.rect);
            CGFloat cy = NSMidY(self.rect);
            CGFloat dx = p.x - cx;
            CGFloat dy = p.y - cy;
            if (self.fill == FastyShapeFillSolid || self.fill == FastyShapeFillTranslucent) {
                return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0;
            }
            return FastyDistanceToEllipseBorder(p, self.rect) <= MAX(tolerance, self.lineWidth / 2.0);
        }
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
        case FastyAnnotToolText:
            return NSPointInRect(p, NSInsetRect(self.rect, -tolerance, -tolerance));
        case FastyAnnotToolLine:
            return FastyDistanceToSegment(p, self.start, self.end) <= MAX(tolerance, self.lineWidth / 2.0);
        case FastyAnnotToolArrow: {
            if (FastyDistanceToSegment(p, self.start, self.end) <= MAX(tolerance, self.lineWidth / 2.0)) {
                return YES;
            }
            CGFloat headRadius = MAX(14.0, self.lineWidth * 3.5);
            return hypot(p.x - self.end.x, p.y - self.end.y) <= MAX(tolerance, headRadius);
        }
        case FastyAnnotToolPen:
            return FastyDistanceToPolyline(p, self.points) <= MAX(tolerance, self.lineWidth / 2.0);
        case FastyAnnotToolHighlight:
            return FastyDistanceToPolyline(p, self.points) <= MAX(tolerance, self.lineWidth / 2.0);
        case FastyAnnotToolCounter:
            return hypot(p.x - self.rect.origin.x, p.y - self.rect.origin.y) <= MAX(16.0, tolerance);
        case FastyAnnotToolEraser:
        case FastyAnnotToolNone:
        default:
            return NO;
    }
}

- (NSDictionary<NSNumber *, NSValue *> *)handles {
    NSMutableDictionary<NSNumber *, NSValue *> *dict = [NSMutableDictionary dictionary];
    switch (self.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
        case FastyAnnotToolText:
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight: {
            NSRect box = [self bounds];
            dict[@(FastyAnnotHandleTopLeft)] = [NSValue valueWithPoint:NSMakePoint(NSMinX(box), NSMaxY(box))];
            dict[@(FastyAnnotHandleTop)] = [NSValue valueWithPoint:NSMakePoint(NSMidX(box), NSMaxY(box))];
            dict[@(FastyAnnotHandleTopRight)] = [NSValue valueWithPoint:NSMakePoint(NSMaxX(box), NSMaxY(box))];
            dict[@(FastyAnnotHandleRight)] = [NSValue valueWithPoint:NSMakePoint(NSMaxX(box), NSMidY(box))];
            dict[@(FastyAnnotHandleBottomRight)] = [NSValue valueWithPoint:NSMakePoint(NSMaxX(box), NSMinY(box))];
            dict[@(FastyAnnotHandleBottom)] = [NSValue valueWithPoint:NSMakePoint(NSMidX(box), NSMinY(box))];
            dict[@(FastyAnnotHandleBottomLeft)] = [NSValue valueWithPoint:NSMakePoint(NSMinX(box), NSMinY(box))];
            dict[@(FastyAnnotHandleLeft)] = [NSValue valueWithPoint:NSMakePoint(NSMinX(box), NSMidY(box))];
            break;
        }
        case FastyAnnotToolLine:
        case FastyAnnotToolArrow:
            dict[@(FastyAnnotHandleStart)] = [NSValue valueWithPoint:self.start];
            dict[@(FastyAnnotHandleEnd)] = [NSValue valueWithPoint:self.end];
            break;
        case FastyAnnotToolCounter:
            dict[@(FastyAnnotHandleStart)] = [NSValue valueWithPoint:self.rect.origin];
            break;
        case FastyAnnotToolEraser:
        case FastyAnnotToolNone:
        default:
            break;
    }
    return dict;
}

- (void)translateByDelta:(NSPoint)delta {
    switch (self.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
        case FastyAnnotToolText:
        case FastyAnnotToolCounter:
            self.rect = NSOffsetRect(self.rect, delta.x, delta.y);
            break;
        case FastyAnnotToolLine:
        case FastyAnnotToolArrow:
            self.start = NSMakePoint(self.start.x + delta.x, self.start.y + delta.y);
            self.end = NSMakePoint(self.end.x + delta.x, self.end.y + delta.y);
            break;
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight:
        case FastyAnnotToolEraser: {
            NSMutableArray<NSValue *> *translated = [NSMutableArray arrayWithCapacity:self.points.count];
            for (NSValue *val in self.points) {
                NSPoint pt = val.pointValue;
                [translated addObject:[NSValue valueWithPoint:NSMakePoint(pt.x + delta.x, pt.y + delta.y)]];
            }
            self.points = translated;
            break;
        }
        case FastyAnnotToolNone:
        default:
            break;
    }
}

- (void)resizeWithHandle:(FastyAnnotHandle)handle toPoint:(NSPoint)point lockAspect:(BOOL)lockAspect {
    (void)lockAspect;
    if (self.tool == FastyAnnotToolLine || self.tool == FastyAnnotToolArrow) {
        if (handle == FastyAnnotHandleStart) {
            self.start = point;
        } else if (handle == FastyAnnotHandleEnd) {
            self.end = point;
        }
        return;
    }
    if (self.tool == FastyAnnotToolCounter) {
        self.rect = NSMakeRect(point.x, point.y, 0, 0);
        return;
    }

    NSRect oldBox = [self bounds];
    CGFloat minX = NSMinX(oldBox);
    CGFloat maxX = NSMaxX(oldBox);
    CGFloat minY = NSMinY(oldBox);
    CGFloat maxY = NSMaxY(oldBox);

    switch (handle) {
        case FastyAnnotHandleTopLeft:
            minX = point.x;
            maxY = point.y;
            break;
        case FastyAnnotHandleTop:
            maxY = point.y;
            break;
        case FastyAnnotHandleTopRight:
            maxX = point.x;
            maxY = point.y;
            break;
        case FastyAnnotHandleRight:
            maxX = point.x;
            break;
        case FastyAnnotHandleBottomRight:
            maxX = point.x;
            minY = point.y;
            break;
        case FastyAnnotHandleBottom:
            minY = point.y;
            break;
        case FastyAnnotHandleBottomLeft:
            minX = point.x;
            minY = point.y;
            break;
        case FastyAnnotHandleLeft:
            minX = point.x;
            break;
        default:
            return;
    }

    if (maxX < minX) {
        CGFloat tmp = minX; minX = maxX; maxX = tmp;
    }
    if (maxY < minY) {
        CGFloat tmp = minY; minY = maxY; maxY = tmp;
    }
    CGFloat minSize = 6.0;
    if (maxX - minX < minSize) maxX = minX + minSize;
    if (maxY - minY < minSize) maxY = minY + minSize;

    NSRect newBox = NSMakeRect(minX, minY, maxX - minX, maxY - minY);

    switch (self.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
        case FastyAnnotToolSpotlight:
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolCrop:
            self.rect = newBox;
            break;
        case FastyAnnotToolText: {
            CGFloat ratio = oldBox.size.height > 0.1 ? newBox.size.height / oldBox.size.height : 1.0;
            self.fontSize = MAX(10.0, self.fontSize * ratio);
            NSDictionary *attrs = @{NSFontAttributeName : [NSFont systemFontOfSize:self.fontSize weight:NSFontWeightSemibold]};
            NSSize textSz = [self.text sizeWithAttributes:attrs];
            self.rect = NSMakeRect(newBox.origin.x, newBox.origin.y, MAX(1.0, textSz.width), MAX(1.0, textSz.height));
            break;
        }
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight: {
            CGFloat oldW = oldBox.size.width;
            CGFloat oldH = oldBox.size.height;
            CGFloat sx = oldW > 0.001 ? newBox.size.width / oldW : 1.0;
            CGFloat sy = oldH > 0.001 ? newBox.size.height / oldH : 1.0;
            NSMutableArray<NSValue *> *scaled = [NSMutableArray arrayWithCapacity:self.points.count];
            for (NSValue *val in self.points) {
                NSPoint pt = val.pointValue;
                CGFloat nx = newBox.origin.x + (pt.x - oldBox.origin.x) * sx;
                CGFloat ny = newBox.origin.y + (pt.y - oldBox.origin.y) * sy;
                [scaled addObject:[NSValue valueWithPoint:NSMakePoint(nx, ny)]];
            }
            self.points = scaled;
            break;
        }
        default:
            break;
    }
}

@end

#pragma mark - 工具样式

@implementation FastyAnnotStyle

+ (instancetype)shared {
    static FastyAnnotStyle *style = nil;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        style = [FastyAnnotStyle new];
        style.tool = FastyAnnotToolNone;
        style.color = FastyPaletteColors()[0];
        style.lineWidth = 4.0;
        style.highlightColor = FastyColorFromHex(0xFFCC00, 1.0);
        style.highlightLineWidth = 18.0;
        style.fontSize = 20.0;
        style.eraserSize = 28.0;
        style.mosaicBlock = 12.0;
        style.blurRadius = 12.0;
        style.fill = FastyShapeFillNone;
        style.arrowStyle = FastyArrowStyleTapered;
        style.rectRounded = NO;
        style.textStroke = NO;
    });
    return style;
}

- (CGFloat)lineWidthForTool:(FastyAnnotTool)tool {
    switch (tool) {
        case FastyAnnotToolEraser:
            return self.eraserSize;
        case FastyAnnotToolCounter:
            return MAX(2.0, self.lineWidth);
        case FastyAnnotToolHighlight:
            return self.highlightLineWidth;
        default:
            return self.lineWidth;
    }
}

- (NSColor *)activeColor {
    return self.tool == FastyAnnotToolHighlight ? self.highlightColor : self.color;
}

- (void)setActiveColor:(NSColor *)color {
    if (self.tool == FastyAnnotToolHighlight) {
        self.highlightColor = color;
    } else {
        self.color = color;
    }
}

/// 该工具是否有二级选项。
- (BOOL)toolHasOptions:(FastyAnnotTool)tool {
    switch (tool) {
        case FastyAnnotToolNone:
        case FastyAnnotToolSpotlight:
            return NO;
        default:
            return YES;
    }
}

@end

#pragma mark - 位图辅助

/// 把 `source` 画进指定像素尺寸的新图（质量可指定）。
static CGImageRef FastyImageScaled(CGImageRef source, CGSize pixels, CGInterpolationQuality quality) {
    if (!source || pixels.width < 1 || pixels.height < 1) {
        return NULL;
    }
    size_t width = (size_t)lround(pixels.width);
    size_t height = (size_t)lround(pixels.height);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(NULL, width, height, 8, 0, space,
                                            kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    if (!ctx) {
        return NULL;
    }
    CGContextSetInterpolationQuality(ctx, quality);
    CGContextDrawImage(ctx, CGRectMake(0, 0, width, height), source);
    CGImageRef out = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return out;
}

CGImageRef FastyAnnotMosaicImage(CGImageRef source, CGFloat blockPixels) {
    if (!source) {
        return NULL;
    }
    size_t w = CGImageGetWidth(source);
    size_t h = CGImageGetHeight(source);
    CGFloat block = MAX(2.0, blockPixels);
    CGSize small = CGSizeMake(MAX(1.0, ceil(w / block)), MAX(1.0, ceil(h / block)));
    CGImageRef down = FastyImageScaled(source, small, kCGInterpolationHigh);
    if (!down) {
        return NULL;
    }
    CGImageRef up = FastyImageScaled(down, CGSizeMake(w, h), kCGInterpolationNone);
    CGImageRelease(down);
    return up;
}

/// 分通道盒式模糊（横竖两遍近似高斯）。
static void FastyBoxBlurBGRA(uint8_t *data, size_t width, size_t height, int radius) {
    if (radius < 1 || width < 2 || height < 2) {
        return;
    }
    const size_t channels = 4;
    uint8_t *scratch = malloc(width * height * channels);
    if (!scratch) {
        return;
    }
    int window = radius * 2 + 1;
    for (size_t y = 0; y < height; y++) {
        int sums[4] = {0, 0, 0, 0};
        uint8_t *row = data + y * width * channels;
        for (int i = -radius; i <= radius; i++) {
            size_t x = (size_t)MAX(0, MIN((int)width - 1, i));
            for (size_t c = 0; c < channels; c++) {
                sums[c] += row[x * channels + c];
            }
        }
        for (size_t x = 0; x < width; x++) {
            uint8_t *dst = scratch + (y * width + x) * channels;
            for (size_t c = 0; c < channels; c++) {
                dst[c] = (uint8_t)(sums[c] / window);
            }
            size_t add = (size_t)MIN((int)width - 1, (int)x + radius + 1);
            size_t sub = (size_t)MAX(0, (int)x - radius);
            for (size_t c = 0; c < channels; c++) {
                sums[c] += row[add * channels + c] - row[sub * channels + c];
            }
        }
    }
    for (size_t x = 0; x < width; x++) {
        int sums[4] = {0, 0, 0, 0};
        for (int i = -radius; i <= radius; i++) {
            size_t y = (size_t)MAX(0, MIN((int)height - 1, i));
            for (size_t c = 0; c < channels; c++) {
                sums[c] += scratch[(y * width + x) * channels + c];
            }
        }
        for (size_t y = 0; y < height; y++) {
            uint8_t *dst = data + (y * width + x) * channels;
            for (size_t c = 0; c < channels; c++) {
                dst[c] = (uint8_t)(sums[c] / window);
            }
            size_t add = (size_t)MIN((int)height - 1, (int)y + radius + 1);
            size_t sub = (size_t)MAX(0, (int)y - radius);
            for (size_t c = 0; c < channels; c++) {
                sums[c] += scratch[(add * width + x) * channels + c]
                    - scratch[(sub * width + x) * channels + c];
            }
        }
    }
    free(scratch);
}

CGImageRef FastyAnnotBlurImage(CGImageRef source, CGFloat radiusPixels) {
    if (!source) {
        return NULL;
    }
    size_t w = CGImageGetWidth(source);
    size_t h = CGImageGetHeight(source);
    if (w < 2 || h < 2) {
        return CGImageRetain(source);
    }
    size_t stride = w * 4;
    uint8_t *data = calloc(h, stride);
    if (!data) {
        return NULL;
    }
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(data, w, h, 8, stride, space,
                                            kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    if (!ctx) {
        free(data);
        return NULL;
    }
    CGContextDrawImage(ctx, CGRectMake(0, 0, w, h), source);
    FastyBoxBlurBGRA(data, w, h, (int)MAX(1.0, lround(radiusPixels)));
    CGImageRef out = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    free(data);
    return out;
}

#pragma mark - 渲染

static void FastySetFill(CGContextRef ctx, NSColor *color, CGFloat alphaScale) {
    NSColor *srgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace] ?: NSColor.redColor;
    CGContextSetRGBFillColor(ctx, srgb.redComponent, srgb.greenComponent, srgb.blueComponent,
                             srgb.alphaComponent * alphaScale);
}

static void FastySetStroke(CGContextRef ctx, NSColor *color, CGFloat alphaScale) {
    NSColor *srgb = [color colorUsingColorSpace:NSColorSpace.sRGBColorSpace] ?: NSColor.redColor;
    CGContextSetRGBStrokeColor(ctx, srgb.redComponent, srgb.greenComponent, srgb.blueComponent,
                               srgb.alphaComponent * alphaScale);
}

/// 相邻点去重（距离小于 0.5 视为重复，避免贝塞尔退化）
static NSArray<NSValue *> *FastyDeduplicatePoints(NSArray<NSValue *> *points) {
    if (points.count <= 1) {
        return points ?: @[];
    }
    NSMutableArray<NSValue *> *result = [NSMutableArray arrayWithCapacity:points.count];
    [result addObject:points.firstObject];
    NSPoint prev = points.firstObject.pointValue;
    for (NSUInteger i = 1; i < points.count; i++) {
        NSPoint curr = points[i].pointValue;
        if (hypot(curr.x - prev.x, curr.y - prev.y) >= 0.5) {
            [result addObject:points[i]];
            prev = curr;
        }
    }
    if (result.count == 1 && points.count > 1) {
        [result addObject:points.lastObject];
    }
    return result;
}

/// 点列 → 平滑贝塞尔路径（中点二次曲线，和 jietu 画笔同款手感）。
static CGPathRef FastyCreateSmoothPath(NSArray<NSValue *> *rawPoints) {
    NSArray<NSValue *> *points = FastyDeduplicatePoints(rawPoints);
    if (points.count < 2) {
        return NULL;
    }
    CGMutablePathRef path = CGPathCreateMutable();
    NSPoint first = points.firstObject.pointValue;
    CGPathMoveToPoint(path, NULL, first.x, first.y);
    if (points.count == 2) {
        NSPoint last = points.lastObject.pointValue;
        CGPathAddLineToPoint(path, NULL, last.x, last.y);
        return path;
    }
    for (NSUInteger i = 1; i + 1 < points.count; i++) {
        NSPoint current = points[i].pointValue;
        NSPoint next = points[i + 1].pointValue;
        NSPoint mid = NSMakePoint((current.x + next.x) / 2.0, (current.y + next.y) / 2.0);
        CGPathAddQuadCurveToPoint(path, NULL, current.x, current.y, mid.x, mid.y);
    }
    NSPoint last = points.lastObject.pointValue;
    CGPathAddLineToPoint(path, NULL, last.x, last.y);
    return path;
}

static NSPoint FastyClampPoint(NSPoint p, CGSize size) {
    return NSMakePoint(MAX(0.0, MIN(p.x, size.width)), MAX(0.0, MIN(p.y, size.height)));
}

/// 箭头：主干 + 头部（实心三角 / 细线 V 形）。
static void FastyDrawArrow(CGContextRef ctx, NSPoint from, NSPoint to, NSColor *color,
                           CGFloat lineWidth, FastyArrowStyle style, CGSize canvas) {
    from = FastyClampPoint(from, canvas);
    to = FastyClampPoint(to, canvas);
    CGFloat dx = to.x - from.x;
    CGFloat dy = to.y - from.y;
    CGFloat length = hypot(dx, dy);
    if (length < 0.5) {
        return;
    }
    CGFloat ux = dx / length;
    CGFloat uy = dy / length;
    CGFloat headLength = MAX(10.0, lineWidth * 3.2);
    CGFloat headWidth = MAX(8.0, lineWidth * 2.6);
    if (headLength > length) {
        headLength = length * 0.8;
        headWidth = MAX(6.0, headLength * 0.8);
    }
    NSPoint base = NSMakePoint(to.x - ux * headLength, to.y - uy * headLength);

    CGContextSetLineCap(ctx, kCGLineCapRound);
    CGContextSetLineJoin(ctx, kCGLineJoinRound);
    CGContextSetLineWidth(ctx, lineWidth);
    FastySetStroke(ctx, color, 1.0);
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, from.x, from.y);
    CGContextAddLineToPoint(ctx, base.x, base.y);
    CGContextStrokePath(ctx);

    CGFloat angle = atan2(uy, ux);
    if (style == FastyArrowStyleLine) {
        CGFloat wing = MAX(7.0, lineWidth * 2.6);
        CGFloat spread = (CGFloat)M_PI * 0.78;
        CGContextBeginPath(ctx);
        CGContextMoveToPoint(ctx, to.x - wing * cos(angle - spread), to.y - wing * sin(angle - spread));
        CGContextAddLineToPoint(ctx, to.x, to.y);
        CGContextAddLineToPoint(ctx, to.x - wing * cos(angle + spread), to.y - wing * sin(angle + spread));
        CGContextStrokePath(ctx);
        return;
    }
    NSPoint left = NSMakePoint(base.x - uy * headWidth / 2.0, base.y + ux * headWidth / 2.0);
    NSPoint right = NSMakePoint(base.x + uy * headWidth / 2.0, base.y - ux * headWidth / 2.0);
    FastySetFill(ctx, color, 1.0);
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, to.x, to.y);
    CGContextAddLineToPoint(ctx, left.x, left.y);
    CGContextAddLineToPoint(ctx, right.x, right.y);
    CGContextClosePath(ctx);
    CGContextFillPath(ctx);
}

/// 矩形 / 椭圆：先填充后描边。
static void FastyDrawShape(CGContextRef ctx, NSRect rect, BOOL isEllipse, NSColor *color,
                           CGFloat lineWidth, FastyShapeFill fill, BOOL rounded) {
    rect = NSInsetRect(rect, lineWidth / 2.0, lineWidth / 2.0);
    if (rect.size.width < 0.5 || rect.size.height < 0.5) {
        return;
    }
    CGPathRef path = NULL;
    if (isEllipse) {
        path = CGPathCreateWithEllipseInRect(rect, NULL);
    } else if (rounded) {
        CGFloat radius = MIN(12.0, MIN(rect.size.width, rect.size.height) / 2.0);
        path = CGPathCreateWithRoundedRect(rect, radius, radius, NULL);
    } else {
        path = CGPathCreateWithRect(rect, NULL);
    }
    if (!path) {
        return;
    }
    if (fill != FastyShapeFillNone) {
        FastySetFill(ctx, color, fill == FastyShapeFillSolid ? 1.0 : 0.3);
        CGContextAddPath(ctx, path);
        CGContextFillPath(ctx);
    }
    CGContextSetLineWidth(ctx, lineWidth);
    CGContextSetLineJoin(ctx, kCGLineJoinRound);
    FastySetStroke(ctx, color, 1.0);
    CGContextAddPath(ctx, path);
    CGContextStrokePath(ctx);
    CGPathRelease(path);
}

/// 聚光灯：整块压暗，只留 rect 内清晰。
static void FastyDrawSpotlight(CGContextRef ctx, NSRect rect, CGSize canvas) {
    NSRect bounds = NSMakeRect(0, 0, canvas.width, canvas.height);
    rect = NSIntersectionRect(rect, bounds);
    CGContextSetRGBFillColor(ctx, 0, 0, 0, 0.55);
    NSRect bands[4] = {
        NSMakeRect(0, NSMaxY(rect), bounds.size.width, NSMaxY(bounds) - NSMaxY(rect)),
        NSMakeRect(0, 0, bounds.size.width, NSMinY(rect)),
        NSMakeRect(0, NSMinY(rect), NSMinX(rect), rect.size.height),
        NSMakeRect(NSMaxX(rect), NSMinY(rect), NSMaxX(bounds) - NSMaxX(rect), rect.size.height),
    };
    for (int i = 0; i < 4; i++) {
        if (bands[i].size.width > 0.4 && bands[i].size.height > 0.4) {
            CGContextFillRect(ctx, bands[i]);
        }
    }
}

/// 序号气泡：实心圆 + 白色序号。
static void FastyDrawCounter(CGContextRef ctx, NSPoint center, NSInteger value, NSColor *color,
                             CGFloat lineWidth, CGSize canvas) {
    center = FastyClampPoint(center, canvas);
    CGFloat radius = MAX(kFastyCounterRadius, lineWidth * 2.0);
    FastySetFill(ctx, color, 1.0);
    CGContextFillEllipseInRect(ctx, CGRectMake(center.x - radius, center.y - radius,
                                               radius * 2, radius * 2));
    NSDictionary *attrs = @{
        NSFontAttributeName : [NSFont systemFontOfSize:radius * 1.15 weight:NSFontWeightBold],
        NSForegroundColorAttributeName : NSColor.whiteColor,
    };
    NSString *label = [NSString stringWithFormat:@"%ld", (long)value];
    NSSize size = [label sizeWithAttributes:attrs];
    [label drawInRect:NSMakeRect(center.x - size.width / 2.0, center.y - size.height / 2.0 + 1.0,
                                size.width, size.height)
       withAttributes:attrs];
}

/// 文字：可先描一层白边，保证深浅底都读得清。
static void FastyDrawText(CGContextRef ctx, FastyAnnotation *annotation, CGSize canvas) {
    (void)ctx;
    NSString *text = annotation.text;
    if (!text.length) {
        return;
    }
    NSPoint origin = FastyClampPoint(annotation.rect.origin, canvas);
    NSFont *font = [NSFont systemFontOfSize:annotation.fontSize weight:NSFontWeightSemibold];
    if (annotation.textStroke) {
        NSDictionary *strokeAttrs = @{
            NSFontAttributeName : font,
            NSForegroundColorAttributeName : NSColor.whiteColor,
            NSStrokeWidthAttributeName : @(-4.0),
            NSStrokeColorAttributeName : [NSColor colorWithWhite:0 alpha:0.9],
        };
        [text drawAtPoint:origin withAttributes:strokeAttrs];
    }
    [text drawAtPoint:origin
        withAttributes:@{
            NSFontAttributeName : font,
            NSForegroundColorAttributeName : annotation.color ?: NSColor.redColor,
        }];
}

static void FastyDrawAnnotation(CGContextRef ctx, FastyAnnotation *annotation, CGImageRef base,
                                NSRect baseDest, CGSize pointSize, CGFloat baseScale) {
    CGSize canvas = pointSize;
    switch (annotation.tool) {
        case FastyAnnotToolRectangle:
        case FastyAnnotToolEllipse:
            FastyDrawShape(ctx, annotation.rect, annotation.tool == FastyAnnotToolEllipse,
                           annotation.color, annotation.lineWidth, annotation.fill,
                           annotation.roundedCorner);
            break;
        case FastyAnnotToolArrow:
            FastyDrawArrow(ctx, annotation.start, annotation.end, annotation.color,
                           annotation.lineWidth, annotation.arrowStyle, canvas);
            break;
        case FastyAnnotToolLine: {
            NSPoint from = FastyClampPoint(annotation.start, canvas);
            NSPoint to = FastyClampPoint(annotation.end, canvas);
            CGContextSetLineWidth(ctx, annotation.lineWidth);
            CGContextSetLineCap(ctx, kCGLineCapRound);
            FastySetStroke(ctx, annotation.color, 1.0);
            CGContextBeginPath(ctx);
            CGContextMoveToPoint(ctx, from.x, from.y);
            CGContextAddLineToPoint(ctx, to.x, to.y);
            CGContextStrokePath(ctx);
            break;
        }
        case FastyAnnotToolPen: {
            NSArray<NSValue *> *points = FastyDeduplicatePoints(annotation.points);
            if (!points.count) {
                break;
            }
            CGFloat lineWidth = MAX(1.0, annotation.lineWidth);
            CGContextSaveGState(ctx);
            FastySetStroke(ctx, annotation.color, 1.0);
            FastySetFill(ctx, annotation.color, 1.0);
            CGContextSetLineWidth(ctx, lineWidth);
            CGContextSetLineCap(ctx, kCGLineCapRound);
            CGContextSetLineJoin(ctx, kCGLineJoinRound);
            if (points.count == 1) {
                NSPoint p = points.firstObject.pointValue;
                CGFloat r = MAX(1.5, lineWidth / 2.0);
                CGContextFillEllipseInRect(ctx, CGRectMake(p.x - r, p.y - r, r * 2.0, r * 2.0));
            } else {
                CGPathRef path = FastyCreateSmoothPath(points);
                if (path) {
                    CGContextAddPath(ctx, path);
                    CGContextStrokePath(ctx);
                    CGPathRelease(path);
                }
            }
            CGContextRestoreGState(ctx);
            break;
        }
        case FastyAnnotToolHighlight: {
            NSArray<NSValue *> *points = FastyDeduplicatePoints(annotation.points);
            if (!points.count) {
                break;
            }
            CGFloat brushWidth = MAX(2.0, annotation.lineWidth);
            CGContextSaveGState(ctx);
            // 透明图层：整笔画完后按 0.38 整体合成到底图上，自身交叉重叠绝不加深（对齐 jietu）
            CGContextSetAlpha(ctx, 0.38);
            CGContextBeginTransparencyLayer(ctx, NULL);
            FastySetStroke(ctx, annotation.color, 1.0);
            FastySetFill(ctx, annotation.color, 1.0);
            CGContextSetLineWidth(ctx, brushWidth);
            CGContextSetLineCap(ctx, kCGLineCapRound);
            CGContextSetLineJoin(ctx, kCGLineJoinRound);

            if (points.count == 1) {
                NSPoint p = points.firstObject.pointValue;
                CGFloat r = brushWidth / 2.0;
                CGContextFillEllipseInRect(ctx, CGRectMake(p.x - r, p.y - r, r * 2.0, r * 2.0));
            } else {
                CGPathRef path = FastyCreateSmoothPath(points);
                if (path) {
                    CGContextAddPath(ctx, path);
                    CGContextStrokePath(ctx);
                    CGPathRelease(path);
                }
            }
            CGContextEndTransparencyLayer(ctx);
            CGContextRestoreGState(ctx);
            break;
        }
        case FastyAnnotToolSpotlight:
            FastyDrawSpotlight(ctx, annotation.rect, canvas);
            break;
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur: {
            NSRect rect = NSIntersectionRect(annotation.rect,
                                             NSMakeRect(0, 0, canvas.width, canvas.height));
            if (rect.size.width < 1.0 || rect.size.height < 1.0 || !base) {
                break;
            }
            // 块效果取底图像素（与 jietu BlockEffects 一致）。
            CGSize basePixels = CGSizeMake(CGImageGetWidth(base), CGImageGetHeight(base));
            CGRect pixelRect = CGRectMake(rect.origin.x * baseScale,
                                          basePixels.height - (rect.origin.y + rect.size.height) * baseScale,
                                          rect.size.width * baseScale,
                                          rect.size.height * baseScale);
            pixelRect = CGRectIntegral(CGRectIntersection(
                pixelRect, CGRectMake(0, 0, basePixels.width, basePixels.height)));
            if (pixelRect.size.width < 1 || pixelRect.size.height < 1) {
                break;
            }
            CGImageRef region = CGImageCreateWithImageInRect(base, pixelRect);
            if (!region) {
                break;
            }
            // 大区域降到 600px 上限处理：细腻无损且拖拽极速 0ms 计算，绝不卡死主线程。
            CGFloat regionScale = CGImageGetWidth(region) / MAX(rect.size.width, 1.0);
            CGFloat regionCap = MIN(1.0, 600.0
                / MAX(MAX(CGImageGetWidth(region), CGImageGetHeight(region)), 1.0));
            CGImageRef working = region;
            if (regionCap < 1.0) {
                working = FastyImageScaled(region,
                                           CGSizeMake(MAX(1.0, round(CGImageGetWidth(region) * regionCap)),
                                                      MAX(1.0, round(CGImageGetHeight(region) * regionCap))),
                                           kCGInterpolationHigh);
                CGImageRelease(region);
                if (!working) {
                    break;
                }
            }
            CGFloat param = annotation.aux * regionScale * regionCap;
            CGImageRef processed = annotation.tool == FastyAnnotToolPixelate
                ? FastyAnnotMosaicImage(working, MAX(2.0, param))
                : FastyAnnotBlurImage(working, MAX(1.0, param));
            CGImageRelease(working);
            if (!processed) {
                break;
            }
            CGContextSaveGState(ctx);
            CGContextSetInterpolationQuality(ctx, kCGInterpolationNone);
            CGContextDrawImage(ctx, NSRectToCGRect(rect), processed);
            CGContextRestoreGState(ctx);
            CGImageRelease(processed);
            break;
        }
        case FastyAnnotToolText:
            FastyDrawText(ctx, annotation, canvas);
            break;
        case FastyAnnotToolCounter:
            FastyDrawCounter(ctx, NSMakePoint(NSMidX(annotation.rect), NSMidY(annotation.rect)),
                             annotation.counterValue, annotation.color, annotation.lineWidth, canvas);
            break;
        case FastyAnnotToolEraser: {
            NSArray<NSValue *> *points = FastyDeduplicatePoints(annotation.points);
            if (!points.count) {
                break;
            }
            CGFloat radius = MAX(4.0, annotation.aux) / 2.0;
            CGContextSaveGState(ctx);
            if (points.count == 1) {
                NSPoint p = points.firstObject.pointValue;
                CGContextAddEllipseInRect(ctx, CGRectMake(p.x - radius, p.y - radius, radius * 2.0, radius * 2.0));
                CGContextClip(ctx);
            } else {
                CGPathRef path = FastyCreateSmoothPath(points);
                if (path) {
                    CGContextAddPath(ctx, path);
                    CGContextSetLineWidth(ctx, radius * 2.0);
                    CGContextSetLineCap(ctx, kCGLineCapRound);
                    CGContextSetLineJoin(ctx, kCGLineJoinRound);
                    CGContextReplacePathWithStrokedPath(ctx);
                    CGContextClip(ctx);
                    CGPathRelease(path);
                }
            }
            // 橡皮 = 把底图那块再铺一遍，擦掉压在上面的标注。
            if (base && !NSIsEmptyRect(baseDest)) {
                CGContextDrawImage(ctx, NSRectToCGRect(baseDest), base);
            }
            CGContextRestoreGState(ctx);
            break;
        }
        case FastyAnnotToolCrop:
        case FastyAnnotToolNone:
            break;
    }
}

CGImageRef FastyAnnotRender(CGImageRef base,
                            NSArray<FastyAnnotation *> *annotations,
                            CGSize pointSize,
                            CGSize pixelSize,
                            BOOL drawsBase) {
    if (pointSize.width < 1 || pointSize.height < 1
        || pixelSize.width < 1 || pixelSize.height < 1) {
        return NULL;
    }
    size_t width = (size_t)lround(pixelSize.width);
    size_t height = (size_t)lround(pixelSize.height);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef ctx = CGBitmapContextCreate(NULL, width, height, 8, 0, space,
                                            kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Host);
    CGColorSpaceRelease(space);
    if (!ctx) {
        return NULL;
    }
    CGContextSetInterpolationQuality(ctx, kCGInterpolationHigh);
    // 统一在「点」坐标系里绘制：先缩放 CTM，底图与标注才能对齐同一套坐标
    CGFloat scale = width / pointSize.width;
    CGFloat baseScale = base ? CGImageGetWidth(base) / MAX(pointSize.width, 1.0) : scale;
    NSRect dest = NSMakeRect(0, 0, pointSize.width, pointSize.height);
    // 文字走 AppKit 绘制，需要把当前上下文切到这张位图上。
    NSGraphicsContext *graphics = [NSGraphicsContext graphicsContextWithCGContext:ctx flipped:NO];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:graphics];
    CGContextSaveGState(ctx);
    CGContextScaleCTM(ctx, scale, scale);
    if (drawsBase && base) {
        CGContextDrawImage(ctx, NSRectToCGRect(dest), base);
    }
    for (FastyAnnotation *annotation in annotations) {
        if (annotation.tool == FastyAnnotToolCrop || ![annotation isMeaningful]) {
            continue;
        }
        FastyDrawAnnotation(ctx, annotation, base, dest, pointSize, baseScale);
    }
    CGContextRestoreGState(ctx);
    [NSGraphicsContext restoreGraphicsState];
    CGImageRef out = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    return out;
}

#pragma mark - 工具栏按钮

/// 圆角方形按钮：悬停浅灰、选中更深。
@interface FastyToolButton : NSButton
@property(nonatomic, assign) BOOL hovered;
@property(nonatomic, assign) BOOL selectedChrome;
- (void)applyChrome;
@end

@implementation FastyToolButton
- (instancetype)initWithFrame:(NSRect)frameRect {
    self = [super initWithFrame:frameRect];
    if (self) {
        self.bordered = NO;
        self.wantsLayer = YES;
        self.focusRingType = NSFocusRingTypeNone;
        self.imagePosition = NSImageOnly;
        self.imageScaling = NSImageScaleProportionallyDown;
        self.layer.cornerRadius = 7.0;
        if (@available(macOS 10.14, *)) {
            self.layer.cornerCurve = kCACornerCurveContinuous;
        }
        [self applyChrome];
    }
    return self;
}
- (BOOL)acceptsFirstMouse:(NSEvent *)event {
    (void)event;
    return YES;
}
- (void)applyChrome {
    CGFloat alpha = self.selectedChrome ? 0.30 : (self.hovered ? 0.16 : 0.0);
    self.layer.backgroundColor = [NSColor colorWithWhite:1.0 alpha:alpha].CGColor;
}
- (void)setSelectedChrome:(BOOL)selectedChrome {
    _selectedChrome = selectedChrome;
    [self applyChrome];
}
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    for (NSTrackingArea *area in [self.trackingAreas copy]) {
        [self removeTrackingArea:area];
    }
    [self addTrackingArea:[[NSTrackingArea alloc]
        initWithRect:self.bounds
             options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways
               owner:self
            userInfo:nil]];
}
- (void)mouseEntered:(NSEvent *)event {
    (void)event;
    self.hovered = YES;
    [self applyChrome];
}
- (void)mouseExited:(NSEvent *)event {
    (void)event;
    self.hovered = NO;
    [self applyChrome];
}
@end

/// 自绘图标按钮（填充模式 / 箭头样式 / 圆角），不依赖不确定的 SF Symbol。
typedef NS_ENUM(NSInteger, FastyGlyphKind) {
    FastyGlyphFillNone = 0,
    FastyGlyphFillTranslucent,
    FastyGlyphFillSolid,
    FastyGlyphArrowTapered,
    FastyGlyphArrowLine,
    FastyGlyphCornerSquare,
    FastyGlyphCornerRound,
    /// 文字描边开关
    FastyGlyphTextStroke,
};

@interface FastyGlyphButton : FastyToolButton
@property(nonatomic, assign) FastyGlyphKind kind;
@end

@implementation FastyGlyphButton
- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    NSRect box = NSInsetRect(self.bounds, 6, 6);
    NSColor *ink = [NSColor colorWithWhite:1 alpha:0.92];
    switch (self.kind) {
        case FastyGlyphFillNone:
        case FastyGlyphFillTranslucent:
        case FastyGlyphFillSolid: {
            NSBezierPath *path = [NSBezierPath bezierPathWithRoundedRect:box xRadius:3 yRadius:3];
            path.lineWidth = 1.5;
            [ink setStroke];
            if (self.kind == FastyGlyphFillSolid) {
                [ink setFill];
                [path fill];
            } else if (self.kind == FastyGlyphFillTranslucent) {
                [[ink colorWithAlphaComponent:0.4] setFill];
                [path fill];
                [path stroke];
            } else {
                [path stroke];
            }
            return;
        }
        case FastyGlyphArrowTapered:
        case FastyGlyphArrowLine: {
            NSPoint from = NSMakePoint(NSMinX(box), NSMinY(box));
            NSPoint to = NSMakePoint(NSMaxX(box), NSMaxY(box));
            [ink setStroke];
            NSBezierPath *shaft = [NSBezierPath bezierPath];
            [shaft moveToPoint:from];
            [shaft lineToPoint:to];
            shaft.lineWidth = 1.6;
            shaft.lineCapStyle = NSLineCapStyleRound;
            [shaft stroke];
            CGFloat wing = self.kind == FastyGlyphArrowTapered ? 6.0 : 5.0;
            NSBezierPath *head = [NSBezierPath bezierPath];
            [head moveToPoint:NSMakePoint(to.x - wing, to.y)];
            [head lineToPoint:to];
            [head lineToPoint:NSMakePoint(to.x, to.y - wing)];
            head.lineWidth = self.kind == FastyGlyphArrowTapered ? 2.4 : 1.6;
            head.lineCapStyle = NSLineCapStyleRound;
            [head stroke];
            return;
        }
        case FastyGlyphCornerSquare:
        case FastyGlyphCornerRound: {
            CGFloat radius = self.kind == FastyGlyphCornerRound ? 6.0 : 0.5;
            NSBezierPath *path = [NSBezierPath bezierPathWithRoundedRect:box xRadius:radius yRadius:radius];
            path.lineWidth = 1.5;
            [ink setStroke];
            [path stroke];
            return;
        }
        case FastyGlyphTextStroke: {
            // 一个带描边的「A」：外圈描边 + 内芯填充
            NSString *letter = @"A";
            NSDictionary *stroke = @{
                NSFontAttributeName : [NSFont systemFontOfSize:13 weight:NSFontWeightBold],
                NSForegroundColorAttributeName : ink,
                NSStrokeWidthAttributeName : @(-4.0),
                NSStrokeColorAttributeName : [NSColor colorWithWhite:1 alpha:0.9],
            };
            [letter drawAtPoint:NSMakePoint(NSMinX(box) + 2, NSMinY(box)) withAttributes:stroke];
            return;
        }
    }
}
@end

/// 色板圆点。
@interface FastySwatchButton : FastyToolButton
@property(nonatomic, strong) NSColor *swatch;
@end

@implementation FastySwatchButton
- (void)setSwatch:(NSColor *)swatch {
    _swatch = swatch;
    [self setNeedsDisplay:YES];
}
- (void)drawRect:(NSRect)dirtyRect {
    (void)dirtyRect;
    NSBezierPath *circle = [NSBezierPath bezierPathWithOvalInRect:NSInsetRect(self.bounds, 3.5, 3.5)];
    [(self.swatch ?: NSColor.redColor) setFill];
    [circle fill];
    NSColor *ring = self.selectedChrome
        ? [NSColor colorWithWhite:1 alpha:0.95]
        : [NSColor colorWithWhite:1 alpha:0.28];
    [ring setStroke];
    circle.lineWidth = self.selectedChrome ? 2.0 : 1.0;
    [circle stroke];
}
@end

#pragma mark - 工具栏

@interface FastyToolbarPanel : NSPanel
@end

@implementation FastyToolbarPanel
- (BOOL)canBecomeKeyWindow {
    return NO;
}
- (BOOL)canBecomeMainWindow {
    return NO;
}
@end

@interface FastyInlineToolbar ()
@property(nonatomic, strong) FastyToolbarPanel *panel;
@property(nonatomic, strong) NSView *card;
@property(nonatomic, strong) NSSlider *slider;
@property(nonatomic, copy) NSArray<FastyToolButton *> *toolButtons;
@property(nonatomic, copy) NSArray<FastySwatchButton *> *swatches;
@property(nonatomic, copy) NSArray<FastyGlyphButton *> *fillButtons;
@property(nonatomic, copy) NSArray<FastyGlyphButton *> *arrowButtons;
@property(nonatomic, copy) NSArray<FastyGlyphButton *> *cornerButtons;
@property(nonatomic, copy) NSArray<FastyGlyphButton *> *textStrokeButtons;
@property(nonatomic, copy) NSArray<FastyToolButton *> *undoRedoButtons;
@property(nonatomic, assign) NSRect lastAnchorRect;
@property(nonatomic, assign) BOOL visible;
@end

@implementation FastyInlineToolbar

- (instancetype)initWithScreen:(NSScreen *)screen {
    self = [super init];
    if (self) {
        _allowsCrop = NO;
        [self buildPanel];
        (void)screen;
    }
    return self;
}

#pragma mark 构建

- (FastyToolButton *)makeButtonWithSymbols:(NSArray<NSString *> *)symbols
                                   tooltip:(NSString *)tooltip
                                    action:(SEL)action
                                      size:(CGFloat)size {
    FastyToolButton *button = [[FastyToolButton alloc] initWithFrame:NSMakeRect(0, 0, size, size)];
    button.target = self;
    button.action = action;
    button.toolTip = tooltip;
    for (NSString *name in symbols) {
        if (@available(macOS 11.0, *)) {
            NSImage *image = [NSImage imageWithSystemSymbolName:name accessibilityDescription:tooltip];
            if (!image) {
                continue;
            }
            NSImageSymbolConfiguration *cfg = [NSImageSymbolConfiguration
                configurationWithPointSize:size * 0.45
                                    weight:NSFontWeightMedium
                                     scale:NSImageSymbolScaleMedium];
            NSImage *configured = [image imageWithSymbolConfiguration:cfg];
            configured.size = NSMakeSize(size * 0.48, size * 0.48);
            button.image = configured;
            button.contentTintColor = [NSColor colorWithWhite:1 alpha:0.92];
            break;
        }
    }
    if (!button.image) {
        button.title = tooltip;
        button.font = [NSFont systemFontOfSize:9 weight:NSFontWeightMedium];
        button.imagePosition = NSImageLeft;
    }
    return button;
}

- (void)buildPanel {
    FastyToolbarPanel *panel = [[FastyToolbarPanel alloc]
        initWithContentRect:NSMakeRect(0, 0, 720, 46)
                  styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
                    backing:NSBackingStoreBuffered
                      defer:NO];
    panel.opaque = NO;
    panel.backgroundColor = NSColor.clearColor;
    panel.hasShadow = YES;
    // 压住冻结遮罩（同为 shielding 级时，后 orderFront 的在更上层；这里再抬一级更稳）
    panel.level = CGShieldingWindowLevel() + 1;
    panel.hidesOnDeactivate = NO;
    panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces
        | NSWindowCollectionBehaviorFullScreenAuxiliary
        | NSWindowCollectionBehaviorStationary;
    panel.releasedWhenClosed = NO;
    panel.animationBehavior = NSWindowAnimationBehaviorNone;
    self.panel = panel;

    NSView *shell = [[NSView alloc] initWithFrame:panel.contentView.bounds];
    shell.wantsLayer = YES;
    shell.layer.cornerRadius = kFastyToolbarRadius;
    shell.layer.masksToBounds = YES;
    if (@available(macOS 10.14, *)) {
        shell.layer.cornerCurve = kCACornerCurveContinuous;
    }
    shell.layer.borderWidth = 0.5;
    shell.layer.borderColor = [NSColor colorWithWhite:1 alpha:0.18].CGColor;

    NSVisualEffectView *glass = [[NSVisualEffectView alloc] initWithFrame:shell.bounds];
    glass.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    glass.blendingMode = NSVisualEffectBlendingModeBehindWindow;
    glass.state = NSVisualEffectStateActive;
    glass.material = NSVisualEffectMaterialHUDWindow;
    glass.appearance = [NSAppearance appearanceNamed:NSAppearanceNameVibrantDark];
    [shell addSubview:glass];
    panel.contentView = shell;
    self.card = shell;

    NSMutableArray<FastyToolButton *> *tools = [NSMutableArray array];
    FastyAnnotTool toolOrder[] = {
        FastyAnnotToolNone, FastyAnnotToolRectangle, FastyAnnotToolEllipse, FastyAnnotToolArrow,
        FastyAnnotToolLine, FastyAnnotToolPen, FastyAnnotToolHighlight, FastyAnnotToolSpotlight,
        FastyAnnotToolPixelate, FastyAnnotToolBlur, FastyAnnotToolText, FastyAnnotToolCounter,
        FastyAnnotToolEraser, FastyAnnotToolCrop,
    };
    NSArray<NSArray<NSString *> *> *symbols = @[
        @[@"cursorarrow"],
        @[@"rectangle"],
        @[@"circle"],
        @[@"arrow.up.right"],
        @[@"line.diagonal", @"minus"],
        @[@"pencil"],
        @[@"highlighter", @"pencil.tip"],
        @[@"rectangle.inset.filled", @"viewfinder"],
        @[@"squareshape.split.3x3", @"square.grid.3x3"],
        @[@"drop.halffull", @"drop"],
        @[@"character.cursor.ibeam", @"textformat"],
        @[@"1.circle"],
        @[@"eraser", @"delete.left"],
        @[@"crop"],
    ];
    NSArray<NSString *> *tipKeys = @[
        @"tool.select", @"tool.rectangle", @"tool.ellipse", @"tool.arrow", @"tool.line",
        @"tool.pen", @"tool.highlight", @"tool.spotlight", @"tool.pixelate", @"tool.blur",
        @"tool.text", @"tool.counter", @"tool.eraser", @"tool.crop",
    ];
    NSArray<NSString *> *tipFallbacks = @[
        @"选择 / 移动选区 (V)", @"矩形 (R)", @"椭圆 (O)", @"箭头 (A)", @"直线 (L)",
        @"画笔 (P)", @"荧光笔 (H)", @"聚光灯 (S)", @"马赛克 (M)", @"模糊 (B)",
        @"文字 (T)", @"序号 (N)", @"橡皮 (E)", @"裁剪 (C)",
    ];
    for (NSUInteger i = 0; i < sizeof(toolOrder) / sizeof(toolOrder[0]); i++) {
        FastyToolButton *button = [self makeButtonWithSymbols:symbols[i]
                                                      tooltip:FastyAnnotLabel(tipKeys[i], tipFallbacks[i])
                                                       action:@selector(toolClicked:)
                                                         size:kFastyToolbarButton];
        button.tag = toolOrder[i];
        [tools addObject:button];
    }
    self.toolButtons = tools;

    self.swatches = [self makeSwatches];
    self.fillButtons = [self makeGlyphButtons:@[@(FastyGlyphFillNone), @(FastyGlyphFillTranslucent), @(FastyGlyphFillSolid)]];
    self.arrowButtons = [self makeGlyphButtons:@[@(FastyGlyphArrowTapered), @(FastyGlyphArrowLine)]];
    self.cornerButtons = [self makeGlyphButtons:@[@(FastyGlyphCornerSquare), @(FastyGlyphCornerRound)]];
    self.textStrokeButtons = [self makeGlyphButtons:@[@(FastyGlyphTextStroke)]];
    for (FastyGlyphButton *button in self.fillButtons) {
        button.toolTip = button.kind == FastyGlyphFillNone
            ? FastyAnnotLabel(@"fill.none", @"不填充")
            : (button.kind == FastyGlyphFillTranslucent
                ? FastyAnnotLabel(@"fill.translucent", @"半透明填充")
                : FastyAnnotLabel(@"fill.solid", @"实心填充"));
    }
    for (FastyGlyphButton *button in self.arrowButtons) {
        button.toolTip = button.kind == FastyGlyphArrowTapered
            ? FastyAnnotLabel(@"arrow.tapered", @"实心箭头")
            : FastyAnnotLabel(@"arrow.line", @"细线箭头");
    }
    for (FastyGlyphButton *button in self.cornerButtons) {
        button.toolTip = button.kind == FastyGlyphCornerSquare
            ? FastyAnnotLabel(@"corner.square", @"直角")
            : FastyAnnotLabel(@"corner.round", @"圆角");
    }
    for (FastyGlyphButton *button in self.textStrokeButtons) {
        button.toolTip = FastyAnnotLabel(@"text.stroke", @"文字描边");
    }

    self.slider = [[NSSlider alloc] initWithFrame:NSMakeRect(0, 0, kFastySliderWidth, 20)];
    self.slider.continuous = YES;
    self.slider.target = self;
    self.slider.action = @selector(sliderChanged:);
    self.slider.controlSize = NSControlSizeSmall;

    NSMutableArray<FastyToolButton *> *undoRedo = [NSMutableArray array];
    NSArray<NSArray<NSString *> *> *undoSymbols = @[@[@"arrow.uturn.backward"], @[@"arrow.uturn.forward"]];
    NSArray<NSString *> *undoKeys = @[@"action.undo", @"action.redo"];
    NSArray<NSString *> *undoFallbacks = @[@"撤销 (⌘Z)", @"重做 (⇧⌘Z)"];
    for (NSUInteger i = 0; i < 2; i++) {
        FastyToolButton *button = [self makeButtonWithSymbols:undoSymbols[i]
                                                      tooltip:FastyAnnotLabel(undoKeys[i], undoFallbacks[i])
                                                       action:@selector(actionClicked:)
                                                         size:kFastyToolbarButton];
        button.tag = i == 0 ? FastyActionUndo : FastyActionRedo;
        [undoRedo addObject:button];
    }
    self.undoRedoButtons = undoRedo;
    [self syncStyleControls];
}

- (NSArray<FastySwatchButton *> *)makeSwatches {
    NSMutableArray<FastySwatchButton *> *buttons = [NSMutableArray array];
    for (NSColor *color in FastyPaletteColors()) {
        FastySwatchButton *button = [[FastySwatchButton alloc]
            initWithFrame:NSMakeRect(0, 0, kFastySwatchSize + 4, kFastySwatchSize + 4)];
        button.swatch = color;
        button.layer.cornerRadius = (kFastySwatchSize + 4) / 2.0;
        button.target = self;
        button.action = @selector(swatchClicked:);
        button.toolTip = FastyAnnotLabel(@"hint.color", @"颜色");
        [buttons addObject:button];
    }
    return buttons;
}

- (NSArray<FastyGlyphButton *> *)makeGlyphButtons:(NSArray<NSNumber *> *)kinds {
    NSMutableArray<FastyGlyphButton *> *buttons = [NSMutableArray array];
    for (NSNumber *kind in kinds) {
        FastyGlyphButton *button = [[FastyGlyphButton alloc]
            initWithFrame:NSMakeRect(0, 0, kFastyGlyphButton, kFastyGlyphButton)];
        button.kind = (FastyGlyphKind)kind.integerValue;
        button.target = self;
        button.action = @selector(glyphClicked:);
        [buttons addObject:button];
    }
    return buttons;
}

#pragma mark 交互

- (void)selectTool:(FastyAnnotTool)tool {
    FastyAnnotStyle *style = FastyAnnotStyle.shared;
    style.tool = (style.tool == tool && tool != FastyAnnotToolNone) ? FastyAnnotToolNone : tool;
    [self syncStyleControls];
    if (self.onToolChange) {
        self.onToolChange(style.tool);
    }
    [self layoutRows];
    if (self.lastAnchorRect.size.width > 0 && self.lastAnchorRect.size.height > 0) {
        [self repositionAnchoredTo:self.lastAnchorRect];
    }
}

- (void)toolClicked:(FastyToolButton *)sender {
    [self selectTool:(FastyAnnotTool)sender.tag];
}

- (void)swatchClicked:(FastySwatchButton *)sender {
    [[FastyAnnotStyle shared] setActiveColor:sender.swatch];
    [self syncStyleControls];
    if (self.onStyleChange) {
        self.onStyleChange();
    }
}

- (void)glyphClicked:(FastyGlyphButton *)sender {
    FastyAnnotStyle *style = FastyAnnotStyle.shared;
    switch (sender.kind) {
        case FastyGlyphFillNone: style.fill = FastyShapeFillNone; break;
        case FastyGlyphFillTranslucent: style.fill = FastyShapeFillTranslucent; break;
        case FastyGlyphFillSolid: style.fill = FastyShapeFillSolid; break;
        case FastyGlyphArrowTapered: style.arrowStyle = FastyArrowStyleTapered; break;
        case FastyGlyphArrowLine: style.arrowStyle = FastyArrowStyleLine; break;
        case FastyGlyphCornerSquare: style.rectRounded = NO; break;
        case FastyGlyphCornerRound: style.rectRounded = YES; break;
        case FastyGlyphTextStroke: style.textStroke = !style.textStroke; break;
    }
    [self syncStyleControls];
    if (self.onStyleChange) {
        self.onStyleChange();
    }
}

- (void)sliderChanged:(NSSlider *)sender {
    FastyAnnotStyle *style = FastyAnnotStyle.shared;
    CGFloat value = sender.doubleValue;
    switch (style.tool) {
        case FastyAnnotToolEraser: style.eraserSize = value; break;
        case FastyAnnotToolText: style.fontSize = value; break;
        case FastyAnnotToolPixelate: style.mosaicBlock = value; break;
        case FastyAnnotToolBlur: style.blurRadius = value; break;
        case FastyAnnotToolHighlight: style.highlightLineWidth = value; break;
        default: style.lineWidth = value; break;
    }
    if (self.onStyleChange) {
        self.onStyleChange();
    }
}

- (void)actionClicked:(FastyToolButton *)sender {
    switch (sender.tag) {
        case FastyActionUndo: if (self.onUndo) self.onUndo(); break;
        case FastyActionRedo: if (self.onRedo) self.onRedo(); break;
        case FastyActionSave: if (self.onSave) self.onSave(); break;
        case FastyActionPin: if (self.onPin) self.onPin(); break;
        case FastyActionCancel: if (self.onCancel) self.onCancel(); break;
        case FastyActionConfirm: if (self.onConfirm) self.onConfirm(); break;
        case FastyActionCropApply: if (self.onCropApply) self.onCropApply(); break;
        case FastyActionCropCancel: if (self.onCropCancel) self.onCropCancel(); break;
        default: break;
    }
}

#pragma mark 状态同步

- (void)syncStyleControls {
    FastyAnnotStyle *style = FastyAnnotStyle.shared;
    for (FastyToolButton *button in self.toolButtons) {
        button.selectedChrome = (FastyAnnotTool)button.tag == style.tool;
    }
    NSColor *activeColor = [style activeColor];
    for (FastySwatchButton *swatch in self.swatches) {
        swatch.selectedChrome = FastyColorEquals(swatch.swatch, activeColor);
    }
    for (FastyGlyphButton *button in self.fillButtons) {
        button.selectedChrome = (button.kind == FastyGlyphFillNone && style.fill == FastyShapeFillNone)
            || (button.kind == FastyGlyphFillTranslucent && style.fill == FastyShapeFillTranslucent)
            || (button.kind == FastyGlyphFillSolid && style.fill == FastyShapeFillSolid);
    }
    for (FastyGlyphButton *button in self.arrowButtons) {
        button.selectedChrome = (button.kind == FastyGlyphArrowTapered && style.arrowStyle == FastyArrowStyleTapered)
            || (button.kind == FastyGlyphArrowLine && style.arrowStyle == FastyArrowStyleLine);
    }
    for (FastyGlyphButton *button in self.cornerButtons) {
        button.selectedChrome = (button.kind == FastyGlyphCornerSquare && !style.rectRounded)
            || (button.kind == FastyGlyphCornerRound && style.rectRounded);
    }
    for (FastyGlyphButton *button in self.textStrokeButtons) {
        button.selectedChrome = style.textStroke;
    }
    switch (style.tool) {
        case FastyAnnotToolEraser:
            self.slider.minValue = 8; self.slider.maxValue = 120; self.slider.doubleValue = style.eraserSize;
            break;
        case FastyAnnotToolText:
            self.slider.minValue = 12; self.slider.maxValue = 72; self.slider.doubleValue = style.fontSize;
            break;
        case FastyAnnotToolPixelate:
            self.slider.minValue = 4; self.slider.maxValue = 40; self.slider.doubleValue = style.mosaicBlock;
            break;
        case FastyAnnotToolBlur:
            self.slider.minValue = 4; self.slider.maxValue = 40; self.slider.doubleValue = style.blurRadius;
            break;
        case FastyAnnotToolCounter:
            self.slider.minValue = 2; self.slider.maxValue = 16; self.slider.doubleValue = style.lineWidth;
            break;
        case FastyAnnotToolHighlight:
            self.slider.minValue = 8;
            self.slider.maxValue = 48;
            self.slider.doubleValue = style.highlightLineWidth;
            break;
        default:
            self.slider.minValue = 1; self.slider.maxValue = 24; self.slider.doubleValue = style.lineWidth;
            break;
    }
}

- (void)setCanUndo:(BOOL)canUndo canRedo:(BOOL)canRedo {
    for (FastyToolButton *button in self.undoRedoButtons) {
        BOOL enabled = button.tag == FastyActionUndo ? canUndo : canRedo;
        button.enabled = enabled;
        button.alphaValue = enabled ? 1.0 : 0.4;
    }
}

#pragma mark 布局

/// 当前工具的二级选项控件（不含撤销 / 动作）。
- (NSArray<NSView *> *)optionViewsForTool:(FastyAnnotTool)tool {
    NSMutableArray<NSView *> *views = [NSMutableArray array];
    switch (tool) {
        case FastyAnnotToolRectangle:
            [views addObject:self.slider];
            [views addObjectsFromArray:self.swatches];
            [views addObjectsFromArray:self.fillButtons];
            [views addObjectsFromArray:self.cornerButtons];
            break;
        case FastyAnnotToolEllipse:
            [views addObject:self.slider];
            [views addObjectsFromArray:self.swatches];
            [views addObjectsFromArray:self.fillButtons];
            break;
        case FastyAnnotToolArrow:
            [views addObject:self.slider];
            [views addObjectsFromArray:self.swatches];
            [views addObjectsFromArray:self.arrowButtons];
            break;
        case FastyAnnotToolLine:
        case FastyAnnotToolPen:
        case FastyAnnotToolHighlight:
        case FastyAnnotToolCounter:
            [views addObject:self.slider];
            [views addObjectsFromArray:self.swatches];
            break;
        case FastyAnnotToolText:
            [views addObject:self.slider];
            [views addObjectsFromArray:self.swatches];
            [views addObjectsFromArray:self.textStrokeButtons];
            break;
        case FastyAnnotToolPixelate:
        case FastyAnnotToolBlur:
        case FastyAnnotToolEraser:
            [views addObject:self.slider];
            break;
        default:
            break;
    }
    return views;
}

/// 重建工具栏内容：工具按允许列表过滤，动作按钮随裁剪模式切换。
- (void)layoutRows {
    FastyAnnotStyle *style = FastyAnnotStyle.shared;
    for (NSView *view in [self.card.subviews copy]) {
        if (view != self.card && ![view isKindOfClass:NSVisualEffectView.class]) {
            [view removeFromSuperview];
        }
    }

    BOOL cropping = style.tool == FastyAnnotToolCrop;
    NSMutableArray<NSView *> *mainRow = [NSMutableArray array];
    if (!cropping) {
        for (FastyToolButton *button in self.toolButtons) {
            if ((FastyAnnotTool)button.tag == FastyAnnotToolCrop && !self.allowsCrop) {
                continue;
            }
            [mainRow addObject:button];
        }
        [mainRow addObjectsFromArray:self.undoRedoButtons];
    }

    NSMutableArray<FastyToolButton *> *actions = [NSMutableArray array];
    if (cropping) {
        FastyToolButton *cancel = [self makeButtonWithSymbols:@[@"xmark"]
            tooltip:FastyAnnotLabel(@"action.cropCancel", @"取消裁剪 (Esc)")
             action:@selector(actionClicked:)
               size:kFastyToolbarButton];
        cancel.tag = FastyActionCropCancel;
        FastyToolButton *apply = [self makeButtonWithSymbols:@[@"checkmark"]
            tooltip:FastyAnnotLabel(@"action.cropApply", @"完成裁剪 (↵)")
             action:@selector(actionClicked:)
               size:kFastyToolbarButton];
        apply.tag = FastyActionCropApply;
        [actions addObject:cancel];
        [actions addObject:apply];
        mainRow = [NSMutableArray arrayWithArray:self.toolButtons];
    } else {
        NSArray<NSArray<NSString *> *> *defs = @[
            @[@"square.and.arrow.down"], @[@"pin"], @[@"xmark"], @[@"checkmark"],
        ];
        NSArray<NSString *> *actionKeys = @[@"action.save", @"action.pin", @"action.cancel", @"action.confirm"];
        NSArray<NSString *> *actionFallbacks = @[@"保存 (⌘S)", @"钉在桌面 (D)", @"关闭 (Esc)", @"完成 (↵ / ⌘C)"];
        NSArray<NSNumber *> *tags = @[@(FastyActionSave), @(FastyActionPin),
                                      @(FastyActionCancel), @(FastyActionConfirm)];
        for (NSUInteger i = 0; i < defs.count; i++) {
            FastyToolButton *button = [self makeButtonWithSymbols:defs[i]
                tooltip:FastyAnnotLabel(actionKeys[i], actionFallbacks[i])
                 action:@selector(actionClicked:)
                   size:kFastyToolbarButton];
            button.tag = tags[i].integerValue;
            [actions addObject:button];
        }
    }

    NSArray<NSView *> *options = cropping ? @[] : [self optionViewsForTool:style.tool];
    BOOL showOptions = options.count > 0 && [[FastyAnnotStyle shared] toolHasOptions:style.tool];

    NSScreen *screen = self.panel.screen ?: NSScreen.mainScreen;
    CGFloat maxWidth = NSWidth(screen.visibleFrame) - 16.0;

    // 宽度算不下就逐步压缩间距，保证工具栏始终完整可见。
    CGFloat spacing = kFastyToolbarSpacing;
    NSArray<NSArray<NSView *> *> *groups = @[mainRow, actions];
    CGFloat fixed = kFastyToolbarPadX * 2 + 9 * 2; // 两组分隔线 + 左右内边距
    CGFloat (^widthAt)(CGFloat) = ^CGFloat(CGFloat s) {
        CGFloat total = fixed;
        for (NSArray<NSView *> *group in groups) {
            for (NSView *view in group) {
                total += NSWidth(view.frame);
            }
            total += s * (group.count > 0 ? group.count - 1 : 0);
        }
        return total;
    };
    for (NSNumber *candidate in @[@(kFastyToolbarSpacing), @2.0, @1.0]) {
        if (widthAt(candidate.doubleValue) <= maxWidth || candidate.doubleValue <= 1.0) {
            spacing = candidate.doubleValue;
            break;
        }
    }
    CGFloat totalWidth = MIN(widthAt(spacing), maxWidth);
    CGFloat optionsWidth = kFastyToolbarPadX * 2;
    for (NSView *view in options) {
        optionsWidth += NSWidth(view.frame) + spacing;
    }
    totalWidth = MAX(totalWidth, MIN(optionsWidth - spacing, maxWidth));

    CGFloat height = kFastyToolbarPadY * 2 + kFastyToolbarButton
        + (showOptions ? (kFastyToolbarOptionsGap + kFastyGlyphButton) : 0.0);
    // 二级菜单在主栏**下面**：主栏在上，二级栏贴底
    CGFloat optionsMidY = kFastyToolbarPadY + kFastyGlyphButton / 2.0;
    CGFloat mainRowBottom = showOptions
        ? kFastyToolbarPadY + kFastyGlyphButton + kFastyToolbarOptionsGap
        : kFastyToolbarPadY;
    CGFloat midY = mainRowBottom + kFastyToolbarButton / 2.0;

    // 主栏前半是工具、后半是撤销 / 重做：两组之间插分隔线
    NSUInteger toolsCount = mainRow.count >= self.undoRedoButtons.count
        ? mainRow.count - self.undoRedoButtons.count : 0;
    CGFloat x = kFastyToolbarPadX;
    for (NSUInteger i = 0; i < mainRow.count; i++) {
        NSView *view = mainRow[i];
        if (i >= toolsCount && i - 1 < toolsCount) {
            [self addSeparatorAt:NSMakePoint(x + 4.0, midY - 11.0) height:22.0];
            x += 9.0;
        }
        view.frame = NSMakeRect(x, midY - NSHeight(view.frame) / 2.0,
                                NSWidth(view.frame), NSHeight(view.frame));
        [self.card addSubview:view];
        x += NSWidth(view.frame) + spacing;
    }
    if (!cropping) {
        [self addSeparatorAt:NSMakePoint(x + 4.0, midY - 11.0) height:22.0];
        x += 9.0;
        for (NSView *view in actions) {
            view.frame = NSMakeRect(x, midY - NSHeight(view.frame) / 2.0,
                                    NSWidth(view.frame), NSHeight(view.frame));
            [self.card addSubview:view];
            x += NSWidth(view.frame) + spacing;
        }
    } else {
        for (NSView *view in actions) {
            view.frame = NSMakeRect(x, midY - NSHeight(view.frame) / 2.0,
                                    NSWidth(view.frame), NSHeight(view.frame));
            [self.card addSubview:view];
            x += NSWidth(view.frame) + spacing;
        }
    }

    if (showOptions) {
        CGFloat startX = kFastyToolbarPadX;
        for (NSView *view in options) {
            CGFloat w = NSWidth(view.frame);
            CGFloat h = NSHeight(view.frame);
            view.frame = NSMakeRect(startX, optionsMidY - h / 2.0, w, h);
            [self.card addSubview:view];
            startX += w + spacing;
        }
    }

    [self.panel setContentSize:NSMakeSize(totalWidth, height)];
    self.card.frame = NSMakeRect(0, 0, totalWidth, height);
    self.visible = YES;
}

- (void)addSeparatorAt:(NSPoint)origin height:(CGFloat)height {
    NSBox *separator = [[NSBox alloc] initWithFrame:NSMakeRect(origin.x, origin.y, 1, height)];
    separator.boxType = NSBoxSeparator;
    separator.alphaValue = 0.35;
    [self.card addSubview:separator];
}

#pragma mark 显示

- (BOOL)isVisible {
    return self.visible && self.panel.isVisible;
}

- (void)showAnchoredTo:(NSRect)selectionCocoaGlobal {
    [self syncStyleControls];
    [self layoutRows];
    [self repositionAnchoredTo:selectionCocoaGlobal];
    [self.panel orderFrontRegardless];
    self.visible = YES;
}

- (void)repositionAnchoredTo:(NSRect)selectionCocoaGlobal {
    if (selectionCocoaGlobal.size.width > 0 && selectionCocoaGlobal.size.height > 0) {
        self.lastAnchorRect = selectionCocoaGlobal;
    }
    NSScreen *screen = self.panel.screen ?: NSScreen.mainScreen;
    for (NSScreen *candidate in NSScreen.screens) {
        if (NSIntersectsRect(candidate.frame, selectionCocoaGlobal)) {
            screen = candidate;
            break;
        }
    }
    NSRect visible = (screen ?: NSScreen.mainScreen).visibleFrame;
    NSSize size = self.panel.frame.size;
    if (size.width < 1) {
        return;
    }
    CGFloat x = NSMidX(selectionCocoaGlobal) - size.width / 2.0;
    x = MAX(NSMinX(visible) + 8.0, MIN(x, NSMaxX(visible) - size.width - 8.0));
    // 工具栏位于选区下方时：固定主栏贴紧选区底边（topBelow 固定），高度增加时向**下方**伸长
    CGFloat topBelow = NSMinY(selectionCocoaGlobal) - kFastyToolbarGap;
    CGFloat yBelow = topBelow - size.height;
    CGFloat above = NSMaxY(selectionCocoaGlobal) + kFastyToolbarGap;
    CGFloat y = yBelow < NSMinY(visible) + 8.0
        ? (above + size.height <= NSMaxY(visible) - 8.0 ? above : NSMinY(visible) + 8.0)
        : yBelow;
    [self.panel setFrame:NSMakeRect(round(x), round(y), size.width, size.height) display:YES];
}

- (void)hide {
    self.visible = NO;
    [self.panel orderOut:nil];
}

@end
