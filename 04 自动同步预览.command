#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
ensure_packages
node scripts/server.mjs --watch --open
