#!/usr/bin/env bash
# @author ixxxxoooo
# 原生标注渲染校验：编译 src-tauri/native/tests 下的检查程序并运行。
# 只依赖系统 clang 与 AppKit，不需要启动 App，也不需要屏幕录制权限。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NATIVE="$ROOT/src-tauri/native"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

# ① 标注渲染 / 会话裁剪：像素级行为校验
clang -fobjc-arc -mmacosx-version-min=10.15 -Wno-deprecated-declarations -Wno-nullability-completeness -I"$NATIVE" \
  "$NATIVE/tests/annotate-render-check.m" \
  "$NATIVE/screenshot-annotate.m" \
  "$NATIVE/screenshot-freeze.m" \
  "$NATIVE/screenshot-overlay-canvas.m" \
  "$NATIVE/screenshot-overlay.m" \
  -framework AppKit -framework CoreGraphics -framework ImageIO -framework QuartzCore \
  -framework ApplicationServices -weak_framework ScreenCaptureKit \
  -o "$OUT/native-check"

"$OUT/native-check"

# ② 遮罩画布绘制：直接调真实 drawRect，断言拖拽中的选框是否可见
clang -fobjc-arc -mmacosx-version-min=10.15 -Wno-deprecated-declarations -Wno-nullability-completeness -I"$NATIVE" \
  "$NATIVE/tests/overlay-canvas-check.m" \
  "$NATIVE/screenshot-annotate.m" \
  "$NATIVE/screenshot-freeze.m" \
  "$NATIVE/screenshot-overlay.m" \
  -framework AppKit -framework CoreGraphics -framework ImageIO -framework QuartzCore \
  -framework ApplicationServices -weak_framework ScreenCaptureKit \
  -o "$OUT/canvas-check"

"$OUT/canvas-check"
