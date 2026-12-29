#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
ensure_packages
node scripts/sync.mjs
echo "同步完成，已保留上次的页面及示例数据。"
open site/index.html
