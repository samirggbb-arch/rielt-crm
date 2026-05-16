#!/bin/sh
# Replace placeholder with actual env var at container start (runtime injection)
sed -i "s|%%VITE_API_URL%%|${VITE_API_URL:-/api}|g" /app/frontend/dist/index.html
exec "$@"
