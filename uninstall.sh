#!/bin/bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

if [ ! -d "$DIR/node_modules/@electron/asar" ] || [ ! -d "$DIR/node_modules/@formatjs/icu-messageformat-parser" ]; then
  npm --prefix "$DIR" ci --ignore-scripts
fi

node "$DIR/cli.js" restore "$@"

echo ""
echo "✅ 还原完成，已恢复官方英文。"
