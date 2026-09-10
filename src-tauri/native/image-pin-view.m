// @author ixxxxoooo
// 拖动、缩放、菜单与文字选区由 AppKit 处理，不经过 WebView/IPC 的逐帧更新。
#import "image-pin.h"
@implementation FastyPinImageView {
    NSTrackingArea *_hoverTracking;
}
- (void)updateTrackingAreas {
    if (_hoverTracking) [self removeTrackingArea:_hoverTracking];
    _hoverTracking = [[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil];
    [self addTrackingArea:_hoverTracking]; [super updateTrackingAreas];
}
- (void)mouseEntered:(NSEvent *)event { self.owner.toolbar.hidden = NO; [self.owner refreshToolbarAppearance]; }
- (void)mouseExited:(NSEvent *)event { self.owner.toolbar.hidden = YES; }
- (BOOL)acceptsFirstResponder { return YES; }
- (NSRect)rectForBlock:(NSDictionary *)block {
    NSSize pixels = self.image.size;
    if (!pixels.width || !pixels.height) return NSZeroRect;
    CGFloat x = [block[@"x"] doubleValue] / pixels.width * self.bounds.size.width;
    CGFloat w = [block[@"width"] doubleValue] / pixels.width * self.bounds.size.width;
    CGFloat h = [block[@"height"] doubleValue] / pixels.height * self.bounds.size.height;
    CGFloat y = self.bounds.size.height - ([block[@"y"] doubleValue] + [block[@"height"] doubleValue]) / pixels.height * self.bounds.size.height;
    return NSMakeRect(x, y, w, h);
}
- (void)drawRect:(NSRect)rect {
    [super drawRect:rect];
    if (self.owner.textScroll.hidden) return;
    [self.owner.blocks enumerateObjectsUsingBlock:^(NSDictionary *block, NSUInteger index, BOOL *stop) {
        (void)stop;
        NSBezierPath *outline = [NSBezierPath bezierPathWithRect:[self rectForBlock:block]];
        if ([self.owner.selected containsIndex:index]) {
            [[NSColor.controlAccentColor colorWithAlphaComponent:0.25] setFill]; [outline fill];
        }
        [NSColor.controlAccentColor setStroke]; [outline stroke];
    }];
}
- (void)mouseDown:(NSEvent *)event {
    [self.window makeKeyWindow];
    NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    if (!self.owner.textScroll.hidden && !self.owner.recognizing) {
        for (NSUInteger index = 0; index < self.owner.blocks.count; index++) {
            if (NSPointInRect(point, [self rectForBlock:self.owner.blocks[index]])) {
                if (!(event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagShift | NSEventModifierFlagControl))) [self.owner.selected removeAllIndexes];
                if ([self.owner.selected containsIndex:index]) [self.owner.selected removeIndex:index];
                else [self.owner.selected addIndex:index];
                [self.owner copySelected]; self.needsDisplay = YES; return;
            }
        }
    }
    [self.window performWindowDragWithEvent:event];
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
    [self resizeBy:exp(-event.scrollingDeltaY * (event.hasPreciseScrollingDeltas ? 0.002 : 0.035)) event:event];
}
- (void)magnifyWithEvent:(NSEvent *)event { [self resizeBy:1 + event.magnification event:event]; }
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
