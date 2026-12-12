#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "============================================================"
echo "  Lody Coffee Shop - Free Online Deploy (Firebase Hosting)"
echo "  Target: https://lody-coffee-shop-ltd.web.app"
echo "============================================================"

if [ ! -d node_modules ]; then
  npm install --no-audit --no-fund
fi

rm -rf dist
npm run build

if ! npx --yes firebase-tools login:list 2>/dev/null | grep -q "@"; then
  npx --yes firebase-tools login
fi

npx --yes firebase-tools deploy --only hosting,firestore:rules --project lody-coffee-shop-ltd || \
  npx --yes firebase-tools deploy --only hosting --project lody-coffee-shop-ltd

echo ""
echo "LIVE URL: https://lody-coffee-shop-ltd.web.app"
