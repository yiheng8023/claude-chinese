#!/bin/bash
set -e

echo ""
echo "===================================================="
echo "   Claude Desktop 可恢复中文汉化工具包"
echo "   (Claude Chinese Localization Toolkit for macOS/Linux)"
echo "===================================================="
echo ""

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

if [ ! -d "$DIR/node_modules/@electron/asar" ] || [ ! -d "$DIR/node_modules/@formatjs/icu-messageformat-parser" ]; then
  npm --prefix "$DIR" ci --ignore-scripts
fi

node "$DIR/cli.js" install "$@"

echo ""
echo "✅ 安装完成，请重新启动 Claude 桌面端。"
