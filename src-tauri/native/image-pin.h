// @author ixxxxoooo
#import <AppKit/AppKit.h>
typedef void (*FastyPinCallback)(const char *identifier, const char *action);
@interface FastyPinController : NSWindowController <NSWindowDelegate>
@property NSString *identifier;
@property NSDictionary *labels;
@property FastyPinCallback callback;
@property NSImageView *imageView;
@property NSStackView *toolbar;
@property NSView *container;
@property NSView *ocrPanel;
@property NSTextField *panelTitle;
@property NSScrollView *textScroll;
@property NSTextView *textView;
@property NSButton *ocrButton;
@property NSButton *editButton;
@property NSButton *dismissTextButton;
@property NSButton *textCopyButton;
@property NSArray<NSDictionary *> *blocks;
@property NSMutableIndexSet *selected;
@property BOOL recognizing;
@property BOOL editing;
@property BOOL panelOpen;
@property CGFloat baseWidth;
@property CGFloat panelWidth;
@property NSSize imageAspectSize;
- (void)performAction:(NSControl *)sender;
- (void)updateResult:(NSDictionary *)result;
- (void)copySelected;
- (void)refreshToolbarAppearance;
- (void)setOcrPanelOpen:(BOOL)open;
- (NSMenu *)contextMenu;
@end
@interface FastyPinImageView : NSImageView
@property(weak) FastyPinController *owner;
- (NSRect)rectForBlock:(NSDictionary *)block;
@end
extern NSMutableDictionary<NSString *, FastyPinController *> *FastyPins;
