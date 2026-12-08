#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "=============================================="
echo "  LLBS Cuts - Portable Setup (macOS / Linux)"
echo "=============================================="

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js 20+ is required."
  exit 1
fi

PY_BIN="$(command -v python3 || command -v python || true)"
if [ -z "$PY_BIN" ]; then
  echo "[ERROR] Python 3.10+ is required."
  exit 1
fi

echo "[1/3] Installing Node & Electron packages..."
npm install

echo "[2/3] Setting up Python AI environment (.venv)..."
if [ ! -x ".venv/bin/python" ]; then
  "$PY_BIN" -m venv .venv
fi
".venv/bin/python" -m pip install --upgrade pip
".venv/bin/python" -m pip install -r requirements.txt

echo "[3/3] Compiling LLBS Cuts..."
npm run compile

echo ""
echo "Done! Launch with: npx electron ."
