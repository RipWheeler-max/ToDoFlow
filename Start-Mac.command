#!/bin/zsh
set -eu
cd "${0:A:h}"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -f client/dist/index.html ]]; then
  echo "请先完整解压 ToDoFlow Next。"
  exit 1
fi
if ! command -v node >/dev/null; then
  echo "网页版需要 Node.js 22.23 或更新版本。也可直接打开单独提供的 Mac 应用。"
  exit 1
fi
exec node sync/local/preview.mjs
