#!/bin/zsh
cd -- "${0:A:h}" || exit 1
source scripts/mac.sh
node scripts/server.mjs --demo --open
