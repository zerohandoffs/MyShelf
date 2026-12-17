#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null; then
  echo 'MyShelf Open requires Node.js 22.13 or newer.'
  read -r "?Press Return to close. "
  exit 1
fi
if [[ -f dist/.local-art || ! -f dist/index.html || ! -f dist/studio.js ]]; then
  [[ -d node_modules/esbuild ]] || npm ci --ignore-scripts --no-audit --no-fund
  node scripts/build.mjs
fi
exec node scripts/start.mjs --open
