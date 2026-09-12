// @author ixxxxoooo
// 强制键盘：基于 Text Input Source (Carbon) 列出并切换输入法

#import "force-keyboard.h"

#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>
#import <stdlib.h>
#import <string.h>

static char *fasty_strdup_utf8(NSString *s) {
  if (!s) {
    return NULL;
  }
  const char *utf8 = [s UTF8String];
  if (!utf8) {
    return NULL;
  }
  return strdup(utf8);
}

/// 在主线程真正执行切换（TIS + NSTextInputContext）
static int fasty_select_keyboard_source_main(NSString *target) {
  if (target.length == 0) {
    return -1;
  }

  // 按 ID 精确查找（比全表扫描更稳）
  NSDictionary *filter = @{
    (__bridge NSString *)kTISPropertyInputSourceID : target,
  };
  CFArrayRef filtered =
      TISCreateInputSourceList((__bridge CFDictionaryRef)filter, false);
  TISInputSourceRef src = NULL;
  if (filtered && CFArrayGetCount(filtered) > 0) {
    src = (TISInputSourceRef)CFArrayGetValueAtIndex(filtered, 0);
    CFRetain(src);
  }
  if (filtered) {
    CFRelease(filtered);
  }

  // 兜底：全量列表再找一次
  if (!src) {
    CFArrayRef list = TISCreateInputSourceList(NULL, false);
    if (list) {
      CFIndex count = CFArrayGetCount(list);
      for (CFIndex i = 0; i < count; i++) {
        TISInputSourceRef cand = (TISInputSourceRef)CFArrayGetValueAtIndex(list, i);
        CFStringRef sid = TISGetInputSourceProperty(cand, kTISPropertyInputSourceID);
        if (sid && [((__bridge NSString *)sid) isEqualToString:target]) {
          src = cand;
          CFRetain(src);
          break;
        }
      }
      CFRelease(list);
    }
  }

  if (!src) {
    NSLog(@"[force_keyboard] 未找到输入源: %@", target);
    return -1;
  }

  OSStatus status = TISSelectInputSource(src);
  CFRelease(src);
  if (status != noErr) {
    NSLog(@"[force_keyboard] TISSelectInputSource 失败 status=%d id=%@", (int)status, target);
    return (int)status;
  }

  // 同步到当前文本输入上下文（WKWebView 获焦后才真正影响打字）
  NSTextInputContext *ctx = [NSTextInputContext currentInputContext];
  if (ctx) {
    ctx.selectedKeyboardInputSource = target;
  }

  return 0;
}

/// TIS 读接口必须在主线程，否则触发 dispatch_assert_queue / SIGTRAP
static char *fasty_list_keyboard_sources_main(void) {
  @autoreleasepool {
    NSMutableArray *out = [NSMutableArray array];
    CFArrayRef list = TISCreateInputSourceList(NULL, false);
    if (!list) {
      return strdup("[]");
    }

    CFIndex count = CFArrayGetCount(list);
    for (CFIndex i = 0; i < count; i++) {
      TISInputSourceRef src = (TISInputSourceRef)CFArrayGetValueAtIndex(list, i);
      CFStringRef category = TISGetInputSourceProperty(src, kTISPropertyInputSourceCategory);
      if (!category ||
          CFStringCompare(category, kTISCategoryKeyboardInputSource, 0) != kCFCompareEqualTo) {
        continue;
      }

      CFBooleanRef enabled = TISGetInputSourceProperty(src, kTISPropertyInputSourceIsEnabled);
      if (enabled && !CFBooleanGetValue(enabled)) {
        continue;
      }

      CFBooleanRef selectable =
          TISGetInputSourceProperty(src, kTISPropertyInputSourceIsSelectCapable);
      if (selectable && !CFBooleanGetValue(selectable)) {
        continue;
      }

      CFStringRef sid = TISGetInputSourceProperty(src, kTISPropertyInputSourceID);
      CFStringRef name = TISGetInputSourceProperty(src, kTISPropertyLocalizedName);
      if (!sid || !name) {
        continue;
      }

      [out addObject:@{
        @"id" : (__bridge NSString *)sid,
        @"name" : (__bridge NSString *)name,
      }];
    }
    CFRelease(list);

    NSError *err = nil;
    NSData *data = [NSJSONSerialization dataWithJSONObject:out options:0 error:&err];
    if (!data) {
      return strdup("[]");
    }
    NSString *json = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    char *result = fasty_strdup_utf8(json);
    return result ? result : strdup("[]");
  }
}

char *fasty_list_keyboard_sources(void) {
  if ([NSThread isMainThread]) {
    return fasty_list_keyboard_sources_main();
  }
  __block char *result = NULL;
  dispatch_sync(dispatch_get_main_queue(), ^{
    result = fasty_list_keyboard_sources_main();
  });
  return result ? result : strdup("[]");
}

static char *fasty_current_keyboard_source_id_main(void) {
  @autoreleasepool {
    TISInputSourceRef cur = TISCopyCurrentKeyboardInputSource();
    if (!cur) {
      return NULL;
    }
    CFStringRef sid = TISGetInputSourceProperty(cur, kTISPropertyInputSourceID);
    char *result = sid ? fasty_strdup_utf8((__bridge NSString *)sid) : NULL;
    CFRelease(cur);
    return result;
  }
}

char *fasty_current_keyboard_source_id(void) {
  if ([NSThread isMainThread]) {
    return fasty_current_keyboard_source_id_main();
  }
  __block char *result = NULL;
  dispatch_sync(dispatch_get_main_queue(), ^{
    result = fasty_current_keyboard_source_id_main();
  });
  return result;
}

int fasty_select_keyboard_source(const char *source_id) {
  if (!source_id || source_id[0] == '\0') {
    return -1;
  }

  @autoreleasepool {
    NSString *target = [NSString stringWithUTF8String:source_id];
    if (!target) {
      return -1;
    }

    // TIS / NSTextInputContext 必须在主线程，否则菜单栏可能变了但打字仍是原输入法
    if (![NSThread isMainThread]) {
      __block int result = -1;
      dispatch_sync(dispatch_get_main_queue(), ^{
        result = fasty_select_keyboard_source_main(target);
      });
      return result;
    }
    return fasty_select_keyboard_source_main(target);
  }
}

void fasty_force_keyboard_apply_after_ms(const char *source_id, int delay_ms) {
  if (!source_id || source_id[0] == '\0') {
    return;
  }
  @autoreleasepool {
    NSString *target = [NSString stringWithUTF8String:source_id];
    if (!target) {
      return;
    }
    int delay = delay_ms < 0 ? 0 : delay_ms;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)delay * NSEC_PER_MSEC),
                   dispatch_get_main_queue(), ^{
                     fasty_select_keyboard_source_main(target);
                   });
  }
}

void fasty_force_keyboard_free(char *s) {
  free(s);
}
