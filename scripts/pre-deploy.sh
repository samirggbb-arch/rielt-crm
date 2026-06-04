#!/usr/bin/env bash
# Local pre-deploy validation for Comisio architecture Block 1 closure.
# No migrations, deploy commands, Telegram calls, or external env secrets required.

set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

info() {
  echo ""
  echo "==> $*"
}

run() {
  echo "+ $*"
  "$@"
}

info "Checking branch"
branch="$(git branch --show-current)"
[[ "$branch" == "dev" ]] || fail "Expected branch dev, got ${branch:-<detached>}"

info "Checking working tree"
dirty="$(
  git status --porcelain --untracked-files=all |
    grep -v '^?? ai-workspace/\.DS_Store$' |
    grep -v '^?? ai-workspace/architecture/comisio-developer-handbook\.docx$' || true
)"

if [[ -n "$dirty" ]]; then
  echo "$dirty"
  if [[ "${PREDEPLOY_ALLOW_DIRTY:-}" == "1" ]]; then
    echo "WARN: PREDEPLOY_ALLOW_DIRTY=1 is set; continuing for local validation of current edits."
  else
    fail "Working tree has dirty files. Commit/stash/revert them before pre-deploy."
  fi
fi

info "Checking Prisma destructive command guard"
if rg -n "prisma[[:space:]]+migrate[[:space:]]+reset|migrate[[:space:]]+reset" package.json backend/package.json .github backend/scripts 2>/dev/null; then
  fail "Forbidden prisma migrate reset reference found."
fi

node <<'NODE'
const fs = require('fs')
const pkg = JSON.parse(fs.readFileSync('backend/package.json', 'utf8'))
const scripts = pkg.scripts || {}
const push = scripts['db:push'] || ''
const force = scripts['db:push:force-dev'] || ''

if (!push.includes('ЗАПРЕЩЕНО') || !push.includes('exit 1')) {
  console.error('FAIL: backend db:push guard is missing or no longer exits with failure.')
  process.exit(1)
}

if (!force.includes('scripts/db-push-guard.sh --force-dev') || !force.includes('prisma db push')) {
  console.error('FAIL: backend db:push:force-dev no longer routes through db-push-guard.sh.')
  process.exit(1)
}
NODE

info "Checking ModalShell invariant"
if rg -n "cm-overlay" frontend/src --glob '*.tsx' | rg -v "frontend/src/components/comisio/modal/ModalShell.tsx"; then
  fail "Raw cm-overlay usage found outside ModalShell."
fi

info "Checking feature page import invariant"
if rg -n "from ['\"]@/features/.*/pages/" frontend/src --glob '*.tsx' | rg -v "^frontend/src/router/index\.tsx:"; then
  fail "Component import from feature pages detected outside router."
fi

info "Checking Calendar interaction invariant"
node <<'NODE'
const fs = require('fs')

function read(path) {
  return fs.readFileSync(path, 'utf8')
}

function assertIncludes(source, needle, message) {
  if (!source.includes(needle)) {
    console.error(`FAIL: ${message}`)
    process.exit(1)
  }
}

const page = read('frontend/src/features/calendar/CalendarPage.tsx')
const month = read('frontend/src/features/calendar/components/MonthView.tsx')
const week = read('frontend/src/features/calendar/components/WeekView.tsx')

assertIncludes(page, "import TaskQuickView from '@/features/tasks/components/TaskQuickView'", 'CalendarPage must import TaskQuickView for task event clicks.')
assertIncludes(page, "import DealQuickView from '@/features/deals/components/DealQuickView'", 'CalendarPage must import DealQuickView for deal event clicks.')
assertIncludes(page, "import ShowingQuickView from '@/features/deals/components/ShowingQuickView'", 'CalendarPage must import ShowingQuickView for showing event clicks.')
assertIncludes(page, 'const handleEventClick = useCallback((event: CalendarEvent)', 'CalendarPage must keep a typed event click handler.')
assertIncludes(page, 'onEventClick={handleEventClick}', 'CalendarPage must pass onEventClick into calendar views.')
assertIncludes(page, 'className="cal-period-empty"', 'CalendarPage must render a period-specific empty state without replacing the calendar grid.')
assertIncludes(page, '<MonthView', 'CalendarPage must still render MonthView.')
assertIncludes(page, '<WeekView', 'CalendarPage must still render WeekView.')

assertIncludes(month, 'onEventClick: (event: CalendarEvent) => void', 'MonthView must accept an event click callback.')
assertIncludes(month, 'onEventClick(ev)', 'MonthView event chips must call onEventClick.')
assertIncludes(month, 'e.stopPropagation()', 'MonthView event chips must preserve day-cell create behavior.')

assertIncludes(week, 'onEventClick: (event: CalendarEvent) => void', 'WeekView must accept an event click callback.')
assertIncludes(week, 'onEventClick(ev)', 'WeekView event chips must call onEventClick.')
assertIncludes(week, 'e.stopPropagation()', 'WeekView event chips must preserve slot create behavior.')
NODE

info "Checking legacy accent in app CSS"
if rg -n "#2D5BFF" \
  frontend/src/components \
  frontend/src/features/dashboard \
  frontend/src/features/deals \
  frontend/src/features/clients \
  frontend/src/features/tasks \
  frontend/src/features/properties \
  frontend/src/features/calendar \
  frontend/src/features/integrations \
  frontend/src/features/settings \
  --glob '*.css'; then
  fail "Legacy #2D5BFF found in app CSS surfaces."
fi

info "Checking obvious secret logging patterns"
if rg -n "console\\.(log|warn|error)\\([^\\n]*(process\\.env\\.[A-Z0-9_]*(TOKEN|SECRET|KEY|PASSWORD|DATABASE_URL)|apiKey|api_key|bearerToken|authToken)" \
  frontend/src backend/src telegram-bot/src eu-gateway/src \
  --glob '!**/node_modules/**'; then
  fail "Potential secret logging pattern found."
fi

info "Running backend tests"
run npm test --workspace backend

info "Building backend"
run npm run build --workspace backend

info "Building frontend"
run npm run build --workspace frontend

info "Running EU gateway tests"
run npm --prefix eu-gateway test

echo ""
echo "Pre-deploy checks passed."
