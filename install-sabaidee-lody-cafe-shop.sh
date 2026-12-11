#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PORT="${PORT:-3001}"
APP_URL="http://localhost:${PORT}"

echo ""
echo "============================================================"
echo "  Sabaidee Lody & Café Shop - macOS / Linux Installer & Launcher"
echo "============================================================"
echo "  Folder: ${SCRIPT_DIR}"
echo "============================================================"
echo ""

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[ERROR] Node.js (LTS) and npm are required."
  if command -v brew >/dev/null 2>&1; then
    echo "  macOS tip: run 'brew install node' then re-run this script."
  else
    echo "  Download from: https://nodejs.org"
  fi
  exit 1
fi

echo "[1/4] Node.js detected: $(node -v)"

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp ".env.example" ".env"
  echo "[2/4] Created .env from .env.example"
else
  echo "[2/4] Environment file ready."
fi

echo "[3/4] Installing dependencies (npm install)..."
if ! npm install --no-audit --no-fund; then
  echo "[3/4] Retrying with --legacy-peer-deps..."
  npm install --legacy-peer-deps --no-audit --no-fund
fi

echo "[4/4] Building production bundle (npm run build)..."
npm run build

# Open browser automatically after server starts
(
  sleep 2
  if command -v open >/dev/null 2>&1; then
    open "$APP_URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$APP_URL" >/dev/null 2>&1 || true
  fi
) &

echo ""
echo "[Sabaidee Lody & Café Shop] Launching server at ${APP_URL}..."
exec env PORT="$PORT" node server.mjs
