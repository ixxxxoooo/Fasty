#!/usr/bin/env bash
# @author ixxxxoooo
# 将「移除隔离」.command 注入到 Tauri 生成的 DMG 根目录（国内常见做法）。
# 当前 Tauri 2.11 DmgConfig 尚无 files 字段，故在打包后二次写入。

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT_SRC="${ROOT}/src-tauri/macos/如果无法打开，请双击这里.command"
DMG_DIR="${ROOT}/src-tauri/target/release/bundle/dmg"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "[inject-dmg] 非 macOS，跳过"
  exit 0
fi

if [[ ! -f "$SCRIPT_SRC" ]]; then
  echo "[inject-dmg] 缺少脚本: $SCRIPT_SRC" >&2
  exit 1
fi

chmod +x "$SCRIPT_SRC"

if [[ ! -d "$DMG_DIR" ]]; then
  echo "[inject-dmg] 未找到 DMG 目录: $DMG_DIR（可能未打包 dmg）"
  exit 0
fi

shopt -s nullglob
dmgs=("${DMG_DIR}"/*.dmg)
if [[ ${#dmgs[@]} -eq 0 ]]; then
  echo "[inject-dmg] 目录中无 .dmg 文件"
  exit 0
fi

SCRIPT_NAME="$(basename "$SCRIPT_SRC")"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/fasty-dmg.XXXXXX")"
cleanup() {
  # 尽量弹出残留挂载
  if [[ -n "${MOUNT_DIR:-}" && -d "$MOUNT_DIR" ]]; then
    hdiutil detach "$MOUNT_DIR" -quiet -force 2>/dev/null || true
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

for dmg in "${dmgs[@]}"; do
  # 跳过中间产物
  case "$dmg" in
    *.rw.dmg|*.temp.dmg) continue ;;
  esac

  echo "[inject-dmg] 处理: $dmg"
  base="$(basename "$dmg" .dmg)"
  rw="${WORK}/${base}.rw.dmg"
  out="${WORK}/${base}.out.dmg"
  MOUNT_DIR=""

  rm -f "$rw" "$out"
  hdiutil convert "$dmg" -format UDRW -o "$rw" -quiet

  # attach 输出里找挂载点
  attach_out="$(hdiutil attach -readwrite -noverify -noautoopen "$rw")"
  # 挂载点可能含空格，取最后一列（制表符分隔）
  MOUNT_DIR="$(echo "$attach_out" | awk -F$'\t' '/\/Volumes\// {print $NF; exit}')"
  MOUNT_DIR="${MOUNT_DIR#"${MOUNT_DIR%%[![:space:]]*}"}"
  MOUNT_DIR="${MOUNT_DIR%"${MOUNT_DIR##*[![:space:]]}"}"
  if [[ -z "$MOUNT_DIR" || ! -d "$MOUNT_DIR" ]]; then
    echo "[inject-dmg] 无法挂载: $rw" >&2
    echo "$attach_out" >&2
    exit 1
  fi

  cp -f "$SCRIPT_SRC" "${MOUNT_DIR}/${SCRIPT_NAME}"
  chmod +x "${MOUNT_DIR}/${SCRIPT_NAME}"
  # 避免脚本本身带隔离标记
  xattr -cr "${MOUNT_DIR}/${SCRIPT_NAME}" 2>/dev/null || true

  # 图标排版：放到 Applications 快捷方式下方，便于看见
  /usr/bin/osascript <<EOF || true
tell application "Finder"
  tell disk "$(basename "$MOUNT_DIR")"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    try
      set position of item "${SCRIPT_NAME}" to {330, 320}
    end try
    close
  end tell
end tell
EOF

  sync
  hdiutil detach "$MOUNT_DIR" -quiet
  MOUNT_DIR=""

  hdiutil convert "$rw" -format UDZO -imagekey zlib-level=9 -o "$out" -quiet
  mv -f "$out" "$dmg"
  echo "[inject-dmg] 已写入「${SCRIPT_NAME}」→ $dmg"
done

echo "[inject-dmg] 完成"
