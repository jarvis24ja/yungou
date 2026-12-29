#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
ensure_packages
node scripts/share.mjs
open 分享
