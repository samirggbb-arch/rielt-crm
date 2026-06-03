#!/usr/bin/env bash
# Deployment smoke check — run after Coolify redeploy
# Usage:
#   BASE_URL=https://staging.evometr.ru bash backend/scripts/smoke-check.sh   # staging
#   BASE_URL=https://comisio.ru         bash backend/scripts/smoke-check.sh   # production

set -euo pipefail

BASE_URL="${BASE_URL:-https://staging.evometr.ru}"
PASS=0
FAIL=0

ok()   { echo "  ✓ $1"; ((PASS++)) || true; }
fail() { echo "  ✗ $1"; ((FAIL++)) || true; }

check_json() {
  local label="$1" url="$2"
  local status body
  body=$(curl -sS -o /tmp/_smoke_body -w "%{http_code}" "$url")
  status=$body
  body=$(cat /tmp/_smoke_body)
  if [[ "$status" == "200" ]] && echo "$body" | grep -q '{'; then
    ok "$label → $status JSON"
  else
    fail "$label → $status (expected 200 JSON)"
  fi
}

check_html() {
  local label="$1" url="$2"
  local status body
  body=$(curl -sS -o /tmp/_smoke_body -w "%{http_code}" "$url")
  status=$body
  body=$(cat /tmp/_smoke_body)
  if [[ "$status" == "200" ]] && echo "$body" | grep -qi 'doctype\|<html'; then
    ok "$label → $status HTML"
  else
    fail "$label → $status (expected 200 HTML)"
  fi
}

echo "Smoke check: $BASE_URL"
echo "────────────────────────────────"

check_json  "GET /api/health"         "$BASE_URL/api/health"
check_html  "GET /app/dashboard"      "$BASE_URL/app/dashboard"
check_html  "GET /app/integrations"   "$BASE_URL/app/integrations"
check_html  "GET /tg/auth"            "$BASE_URL/tg/auth"
check_html  "GET / (root)"            "$BASE_URL/"

echo "────────────────────────────────"
echo "Result: $PASS passed, $FAIL failed"

[[ $FAIL -eq 0 ]]
