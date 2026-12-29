#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
ensure_packages
node scripts/github.mjs publish
open 'https://jarvis24ja.github.io/yungou/'
