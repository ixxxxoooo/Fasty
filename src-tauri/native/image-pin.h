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
/// 原地标注后按新文件重新载入画面并贴合窗口尺寸。
- (BOOL)reloadImageFromPath:(NSString *)path;
/// 临时隐没 / 复现（原地编辑期间让位给遮罩）。
- (void)setVisible:(BOOL)visible;
@end
@interface FastyPinImageView : NSImageView
@property(weak) FastyPinController *owner;
- (NSRect)rectForBlock:(NSDictionary *)block;
@end
extern NSMutableDictionary<NSString *, FastyPinController *> *FastyPins;
