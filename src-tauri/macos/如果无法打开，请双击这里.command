#!/bin/bash
# @author ixxxxoooo
# 如果 Fasty 提示「已损坏 / 无法打开」，请双击本文件。
# 会弹出系统密码框，移除 macOS 隔离属性（com.apple.quarantine）。

set -euo pipefail

APP_NAME="Fasty.app"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CANDIDATES=(
  "/Applications/${APP_NAME}"
  "${SCRIPT_DIR}/${APP_NAME}"
)

clear_quarantine() {
  local path="$1"
  # 用管理员权限弹 GUI 密码框，避免用户在终端里敲 sudo
  /usr/bin/osascript <<EOF
do shell script "xattr -cr " & quoted form of "${path}" with administrator privileges
EOF
}

fixed=()
missing=()

for path in "${CANDIDATES[@]}"; do
  if [[ -d "$path" ]]; then
    if clear_quarantine "$path"; then
      fixed+=("$path")
    else
      /usr/bin/osascript -e "display alert \"移除隔离失败\" message \"无法处理：${path}\" as critical"
      exit 1
    fi
  else
    missing+=("$path")
  fi
done

if [[ ${#fixed[@]} -eq 0 ]]; then
  /usr/bin/osascript -e 'display alert "未找到 Fasty.app" message "请先把 Fasty.app 拖到「应用程序」文件夹，再双击本脚本。" as critical'
  exit 1
fi

list="$(printf '• %s\n' "${fixed[@]}")"
/usr/bin/osascript <<EOF
display dialog "已移除隔离属性，可以正常打开 Fasty 了。

已处理：
${list}

若仍无法打开：右键 Fasty.app → 打开 → 仍要打开。" buttons {"好"} default button 1 with title "Fasty"
EOF
