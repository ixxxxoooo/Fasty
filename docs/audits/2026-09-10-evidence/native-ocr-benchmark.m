// @author ixxxxoooo
#import <Foundation/Foundation.h>
#include <time.h>
extern void fasty_ocr_warmup(void);
extern char *fasty_ocr_recognize(const char *, const char *);
extern void fasty_ocr_free(char *);
int main(int argc, char **argv) {
  if (argc != 2) return 2;
  @autoreleasepool {
    CFAbsoluteTime start = CFAbsoluteTimeGetCurrent();
    fasty_ocr_warmup();
    printf("warmup_ms=%.1f\n", (CFAbsoluteTimeGetCurrent()-start)*1000);
    for(int i=0; i<5; i++) {
      start=CFAbsoluteTimeGetCurrent();
      char *result=fasty_ocr_recognize(argv[1],"zh-Hans,en");
      printf("run=%d ms=%.1f result=%s\n",i+1,(CFAbsoluteTimeGetCurrent()-start)*1000,result);
      fasty_ocr_free(result);
    }
  }
}
