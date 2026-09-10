// @author ixxxxoooo
// 拖动、缩放、菜单与文字选区由 AppKit 处理，不经过 WebView/IPC 的逐帧更新。
#import "image-pin.h"
@implementation FastyPinImageView {
    NSTrackingArea *_hoverTracking;
    BOOL _selecting;
    NSPoint _selectionStart;
    NSRect _selectionRect;
}
- (void)updateTrackingAreas {
    if (_hoverTracking) [self removeTrackingArea:_hoverTracking];
    _hoverTracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil];
    [self addTrackingArea:_hoverTracking]; [super updateTrackingAreas];
}
- (void)mouseEntered:(NSEvent *)event { self.owner.toolbar.hidden = NO; [self.owner refreshToolbarAppearance]; }
- (void)mouseExited:(NSEvent *)event { self.owner.toolbar.hidden = YES; }
- (BOOL)acceptsFirstResponder { return YES; }
// 图片按比例居中绘制时的实际内容矩形，用于把 OCR 像素坐标映射到视图坐标。
- (NSRect)imageContentRect {
    NSSize view = self.bounds.size;
    NSSize pixels = self.image.size;
    if (pixels.width <= 0 || pixels.height <= 0 || view.width <= 0 || view.height <= 0) return self.bounds;
    CGFloat scale = MIN(view.width / pixels.width, view.height / pixels.height);
    CGFloat w = pixels.width * scale, h = pixels.height * scale;
    return NSMakeRect((view.width - w) / 2.0, (view.height - h) / 2.0, w, h);
}
- (NSRect)rectForBlock:(NSDictionary *)block {
    NSSize pixels = self.image.size;
    if (!pixels.width || !pixels.height) return NSZeroRect;
    NSRect content = [self imageContentRect];
    CGFloat x = content.origin.x + [block[@"x"] doubleValue] / pixels.width * content.size.width;
    CGFloat w = [block[@"width"] doubleValue] / pixels.width * content.size.width;
    CGFloat h = [block[@"height"] doubleValue] / pixels.height * content.size.height;
    CGFloat y = content.origin.y + content.size.height - ([block[@"y"] doubleValue] + [block[@"height"] doubleValue]) / pixels.height * content.size.height;
    return NSMakeRect(x, y, w, h);
}
// OCR 结果就绪后，允许在图片上拖拽框选文字块。
- (BOOL)selectionEnabled { return self.owner.blocks.count > 0 && !self.owner.recognizing; }
- (void)drawRect:(NSRect)rect {
    [super drawRect:rect];
    if (self.owner.blocks.count) {
        [self.owner.blocks enumerateObjectsUsingBlock:^(NSDictionary *block, NSUInteger index, BOOL *stop) {
            (void)stop;
            NSBezierPath *outline = [NSBezierPath bezierPathWithRect:[self rectForBlock:block]];
            if ([self.owner.selected containsIndex:index]) {
                [[NSColor.controlAccentColor colorWithAlphaComponent:0.25] setFill]; [outline fill];
            }
            [NSColor.controlAccentColor setStroke]; [outline stroke];
        }];
    }
    if (_selecting && _selectionRect.size.width >= 1 && _selectionRect.size.height >= 1) {
        NSBezierPath *marquee = [NSBezierPath bezierPathWithRect:_selectionRect];
        [[NSColor.controlAccentColor colorWithAlphaComponent:0.15] setFill]; [marquee fill];
        [NSColor.controlAccentColor setStroke];
        CGFloat dash[2] = {4.0, 2.0};
        [marquee setLineDash:dash count:2 phase:0];
        [marquee stroke];
    }
}
- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    [self.window makeFirstResponder:self];
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    if ([self selectionEnabled]) {
        _selecting = YES; _selectionStart = point; _selectionRect = NSZeroRect;
        if (!(event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift))) [self.owner.selected removeAllIndexes];
        self.needsDisplay = YES; return;
    }
    [self.window performWindowDragWithEvent:event];
}
- (void)mouseDragged:(NSEvent *)event {
    if (!_selecting) { [super mouseDragged:event]; return; }
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    _selectionRect = NSMakeRect(MIN(_selectionStart.x, point.x), MIN(_selectionStart.y, point.y), fabs(point.x - _selectionStart.x), fabs(point.y - _selectionStart.y));
    [self.owner.selected removeAllIndexes];
    [self.owner.blocks enumerateObjectsUsingBlock:^(NSDictionary *block, NSUInteger index, BOOL *stop) {
        (void)stop;
        if (NSIntersectsRect(_selectionRect, [self rectForBlock:block])) [self.owner.selected addIndex:index];
    }];
    self.needsDisplay = YES;
}
- (void)mouseUp:(NSEvent *)event {
    if (!_selecting) { [super mouseUp:event]; return; }
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    // 位移很小视为单击：选中点击到的文字块（支持 Cmd/Shift 多选）。
    if (fabs(point.x - _selectionStart.x) < 3 && fabs(point.y - _selectionStart.y) < 3) {
        for (NSUInteger index = 0; index < self.owner.blocks.count; index++) {
            if (NSPointInRect(_selectionStart, [self rectForBlock:self.owner.blocks[index]])) {
                if (!(event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagControl))) [self.owner.selected removeAllIndexes];
                if ([self.owner.selected containsIndex:index]) [self.owner.selected removeIndex:index];
                else [self.owner.selected addIndex:index];
                break;
            }
        }
    }
    _selecting = NO; _selectionRect = NSZeroRect;
    self.needsDisplay = YES;
}
- (void)resizeBy:(CGFloat)factor event:(NSEvent *)event {
    NSRect frame = self.window.frame;
    CGFloat target = fmax(64, fmin(self.owner.baseWidth * 5, fmax(self.owner.baseWidth * 0.2, frame.size.width * factor)));
    factor = target / frame.size.width;
    NSPoint point = [self.window convertPointToScreen:event.locationInWindow];
    NSRect next = NSMakeRect(point.x - (point.x - frame.origin.x) * factor, point.y - (point.y - frame.origin.y) * factor, frame.size.width * factor, frame.size.height * factor);
    [self.window setFrame:next display:YES animate:NO];
}
- (void)scrollWheel:(NSEvent *)event {
    if (self.owner.panelOpen) return;
    [self resizeBy:exp(-event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 0.002 : 0.035)) event:event];
}
- (void)magnifyWithEvent:(NSEvent *)event {
    if (self.owner.panelOpen) return;
    [self resizeBy:1 + event.magnification event:event];
}
- (void)keyDown:(NSEvent *)event {
    BOOL command = (event.modifierFlags & NSEventModifierFlagCommand) != 0;
    if (event.keyCode == 53 || (command && [event.charactersIgnoringModifiers isEqualToString:@"w"])) { [self.window close]; return; }
    if (command && [event.charactersIgnoringModifiers isEqualToString:@"c"]) {
        if (self.owner.selected.count) [self.owner copySelected];
        else { NSButton *sender = [NSButton new]; sender.identifier = @"copy"; [self.owner performAction:sender]; }
        return;
    }
    [super keyDown:event];
}
- (NSMenu *)menuForEvent:(NSEvent *)event { return [self.owner contextMenu]; }
@end
