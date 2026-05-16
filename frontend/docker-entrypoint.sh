#!/bin/sh
set -e

INDEX=/app/frontend/dist/index.html
RESOLVED="${VITE_API_URL:-/api}"

echo "[entrypoint] VITE_API_URL=${RESOLVED}"

if [ -f "$INDEX" ]; then
  sed -i "s|%%VITE_API_URL%%|${RESOLVED}|g" "$INDEX"
  echo "[entrypoint] patched $INDEX"
else
  echo "[entrypoint] WARNING: $INDEX not found, skipping patch"
fi

exec "$@"
