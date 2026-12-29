#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
ensure_packages
echo '将最新的 Figma 本地副本同步至旧版 chatgpt.site 站点（不影响 GitHub Pages），请保持联网。'
node scripts/publish.mjs
open 'https://yungou-heritage-atlas.fairypatio32.chatgpt.site'
