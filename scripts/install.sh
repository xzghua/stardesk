#!/bin/sh
# StarDesk 安装 / 更新（macOS、Linux）
#   curl -fsSL https://raw.githubusercontent.com/xzghua/stardesk/master/scripts/install.sh | sh
# 下载最新 Release 的安装包，解压到 ~/StarDesk（可用 STARDESK_DIR 改位置）。
# 第一次：在 chrome://extensions 开启「开发者模式」→「加载已解压的扩展程序」选这个文件夹。
# 以后更新：再运行一次这条命令，然后在插件里点「重新加载插件」。
set -eu

REPO="xzghua/stardesk"
DIR="${STARDESK_DIR:-${HOME}/StarDesk}"

say() { printf '%s\n' "$*"; }
fail() { printf '✗ %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "需要 curl"
command -v unzip >/dev/null 2>&1 || fail "需要 unzip"

# 最新版本：跟随 /releases/latest 的跳转（不占 GitHub API 次数）
URL=$(curl -fsSIL -o /dev/null -w '%{url_effective}' "https://github.com/${REPO}/releases/latest") || fail "连不上 GitHub"
TAG=${URL##*/}
case "${TAG}" in v*) ;; *) fail "没找到最新版本（${URL}）" ;; esac
VER=${TAG#v}

# 目标文件夹已存在时，必须是 StarDesk，避免误删别的东西
if [ -e "${DIR}" ]; then
  [ -f "${DIR}/manifest.json" ] && grep -q '"StarDesk' "${DIR}/manifest.json" || fail "${DIR} 已存在但不是 StarDesk 的文件夹，换个位置：STARDESK_DIR=/路径 sh install.sh"
  OLD=$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "${DIR}/manifest.json" | head -n 1)
  if [ "${OLD}" = "${VER}" ]; then say "✓ 已经是最新版本 v${VER}（${DIR}）"; exit 0; fi
fi

TMP=$(mktemp -d)
trap 'rm -rf "${TMP}"' EXIT
say "↓ 下载 StarDesk v${VER} …"
curl -fSL --progress-bar -o "${TMP}/stardesk.zip" "https://github.com/${REPO}/releases/download/${TAG}/stardesk-${VER}-chrome.zip" || fail "下载失败"
mkdir "${TMP}/new"
unzip -q "${TMP}/stardesk.zip" -d "${TMP}/new" || fail "解压失败"
[ -f "${TMP}/new/manifest.json" ] || fail "安装包内容不对"

mkdir -p "$(dirname "${DIR}")"
if [ -e "${DIR}" ]; then
  rm -rf "${DIR}.old"
  mv "${DIR}" "${DIR}.old"
  mv "${TMP}/new" "${DIR}"
  rm -rf "${DIR}.old"
  say "✓ 已更新到 v${VER}：${DIR}"
  say "  回到浏览器，在 StarDesk 的更新提示里点「重新加载插件」（或在扩展管理页点刷新 ⟳）。"
else
  mv "${TMP}/new" "${DIR}"
  say "✓ 已安装 v${VER}：${DIR}"
  say "  接下来：打开 chrome://extensions（Edge：edge://extensions）→ 开启「开发者模式」"
  say "  →「加载已解压的扩展程序」→ 选择 ${DIR}"
fi
