#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ $# -eq 0 ]]; then
    npm install
elif [[ $# -eq 1 && $1 == --ci ]]; then
    npm ci
else
    echo "Usage: $0 [--ci]" >&2
    exit 2
fi

npm test
node_modules/.bin/mocha scripts/ruuvi_gw_ui_script.test.js

if [[ -z "${PUPPETEER_EXECUTABLE_PATH:-}" ]]; then
    # Populate Puppeteer's cache even when npm skipped its postinstall script.
    node_modules/.bin/puppeteer browsers install
fi

# Both Webpack configurations clean build/ before writing the bundle.
for mode in dev prod; do
    npm run "build-$mode"
    node_modules/.bin/mocha 'tests/browser/**/*.test.js'
done
