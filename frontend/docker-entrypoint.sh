#!/bin/sh
set -e

INDEX=/app/frontend/dist/index.html
RESOLVED="${VITE_API_URL:-/api}"
FOUNDER_LAB="${VITE_ENABLE_FOUNDER_LAB:-false}"

echo "[entrypoint] VITE_API_URL=${RESOLVED}"
echo "[entrypoint] VITE_ENABLE_FOUNDER_LAB=${FOUNDER_LAB}"

if [ -f "$INDEX" ]; then
  sed -i "s|%%VITE_API_URL%%|${RESOLVED}|g" "$INDEX"
  sed -i "s|%%VITE_ENABLE_FOUNDER_LAB%%|${FOUNDER_LAB}|g" "$INDEX"
  echo "[entrypoint] patched $INDEX"
else
  echo "[entrypoint] WARNING: $INDEX not found, skipping patch"
fi

exec "$@"
