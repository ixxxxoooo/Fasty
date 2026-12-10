#!/bin/bash
# @author ixxxxoooo
# 发布正式版（仅 macOS，本地构建，不走 GitHub CI）：
#   构建 DMG → 生成 appcast.json → 打 tag → 推送 → 创建 GitHub Release。
# 应用内「检查更新」读取 releases/latest/download/appcast.json，发布后自动生效。
#
# 用法：先把 package.json / src-tauri/tauri.conf.json / src-tauri/Cargo.toml 的版本号改成同一个新版本，
#       提交并推送，再运行  scripts/publish.sh
#   FASTY_NOTES="更新说明;第二条"   可选，缺省取上一个 tag 以来的提交标题（最多 30 条，分号分隔）
#   FASTY_DRY_RUN=1                 只构建并生成 appcast，不打 tag、不推送、不创建 Release
set -eu
cd "$(dirname "$0")/.."

REPO="ixxxxoooo/Fasty"
VERSION=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json | head -1)
case "$VERSION" in [0-9]*.[0-9]*.[0-9]*) ;; *) echo "错误：版本号格式不正确：'$VERSION'" >&2; exit 1;; esac
TAG="v$VERSION"

# 三处版本号必须一致，否则应用内显示的版本与更新比较的版本会错位
TAURI_VER=$(sed -n 's/^  "version": "\(.*\)",$/\1/p' src-tauri/tauri.conf.json | head -1)
CARGO_VER=$(sed -n 's/^version = "\(.*\)"$/\1/p' src-tauri/Cargo.toml | head -1)
if [ "$TAURI_VER" != "$VERSION" ] || [ "$CARGO_VER" != "$VERSION" ]; then
  echo "错误：版本号不一致 package.json=$VERSION tauri.conf.json=$TAURI_VER Cargo.toml=$CARGO_VER" >&2
  exit 1
fi

git rev-parse "$TAG" >/dev/null 2>&1 && { echo "错误：tag $TAG 已存在，请先提升版本号并提交" >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "错误：工作区有未提交改动，发布的必须是已提交的代码" >&2; exit 1; }
[ "${FASTY_DRY_RUN:-}" = 1 ] || command -v gh >/dev/null || { echo "错误：需要 GitHub CLI（gh）并已登录" >&2; exit 1; }
git fetch -q origin
[ "$(git rev-parse HEAD)" = "$(git rev-parse '@{u}' 2>/dev/null || git rev-parse HEAD)" ] \
  || { echo "错误：HEAD 与远端不一致，请先推送（发布的提交必须已在远端）" >&2; exit 1; }

PREV=$(git describe --tags --abbrev=0 2>/dev/null || true)
if [ -z "${FASTY_NOTES:-}" ]; then
  FASTY_NOTES=$(git log "${PREV:+$PREV..}HEAD" -n 30 --pretty='%s' | paste -sd ';' -)
fi

echo "==> 构建 DMG（${VERSION}）"
pnpm tauri:build:dmg
DMG_SRC=$(ls src-tauri/target/release/bundle/dmg/Fasty_"$VERSION"_*.dmg | head -1)
[ -f "$DMG_SRC" ] || { echo "错误：没有找到 Fasty_${VERSION}_*.dmg" >&2; exit 1; }

# 校验 DMG 内 .app 的签名完整：签名失效的应用被浏览器下载后，系统会提示「已损坏」
MNT=$(mktemp -d "${TMPDIR:-/tmp}/fasty-verify.XXXXXX")
hdiutil attach -nobrowse -readonly -mountpoint "$MNT" "$DMG_SRC" >/dev/null
if ! codesign --verify --deep --strict "$MNT/Fasty.app" 2>/dev/null; then
  hdiutil detach "$MNT" -quiet || true
  echo "错误：DMG 内 Fasty.app 签名无效（会被系统提示已损坏）。请确认 tauri.conf.json 里 bundle.macOS.signingIdentity 为 \"-\"" >&2
  exit 1
fi
hdiutil detach "$MNT" -quiet || true

mkdir -p dist-release
DMG_NAME=$(basename "$DMG_SRC")
cp "$DMG_SRC" "dist-release/$DMG_NAME"
SHA=$(shasum -a 256 "dist-release/$DMG_NAME" | awk '{print $1}')

# appcast.json：应用读取的平铺格式；notes 用 python 转义
VERSION="$VERSION" SHA="$SHA" REPO="$REPO" TAG="$TAG" DMG_NAME="$DMG_NAME" FASTY_NOTES="$FASTY_NOTES" python3 - <<'PY'
import json, os
e = os.environ
entry = {
    "version": e["VERSION"],
    "url": f'https://github.com/{e["REPO"]}/releases/download/{e["TAG"]}/{e["DMG_NAME"]}',
    "sha256": e["SHA"],
    "notes": e["FASTY_NOTES"],
}
json.dump(entry, open("dist-release/appcast.json", "w"), ensure_ascii=False, indent=2)
PY
echo "==> $DMG_NAME ($(du -sh "dist-release/$DMG_NAME" | cut -f1)) sha256=$SHA"

if [ "${FASTY_DRY_RUN:-}" = 1 ]; then
  echo "==> 演练完成（FASTY_DRY_RUN=1）：未打 tag、未推送、未创建 Release。产物在 dist-release/"
  exit 0
fi

git tag -a "$TAG" -m "Fasty $VERSION"
git push origin "$TAG"
gh release create "$TAG" --repo "$REPO" --title "Fasty $VERSION" \
  --notes "$(printf '%s\n' "$FASTY_NOTES" | tr ';' '\n' | sed 's/^/- /')" --latest \
  "dist-release/$DMG_NAME" dist-release/appcast.json
echo "已发布：https://github.com/$REPO/releases/tag/$TAG"
