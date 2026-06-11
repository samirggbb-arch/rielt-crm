#!/bin/sh
# TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — NON-DESTRUCTIVE diagnostics.
# Run on the EU server BEFORE smoke-testing the staging/prod Telegram bot.
# It only INSPECTS: it lists the managed bot containers, the node processes Docker
# owns, and any STRAY manual `node src/bot.js` / `npm start` bot process running
# OUTSIDE Docker. It NEVER kills anything and NEVER prints tokens/secrets.
#
# Why: a manual node/npm bot process alongside the managed container is a SECOND
# poller for the same bot token → TELEGRAM_409 + duplicate replies (the incident).
#
# Usage:  sh telegram-bot/scripts/check-runtime-processes.sh
# Exit:   always 0 (diagnostics only). Read the output and act manually.

set -u

echo "=== Telegram bot runtime check (read-only) ==="
echo

echo "--- 1. Managed bot containers (expected: comisio-telegram-bot-staging / -prod) ---"
docker ps --filter "name=comisio-telegram-bot" \
  --format 'table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null \
  || echo "(docker not available here)"
echo

echo "--- 2. Node processes OWNED by each managed container (expected: one 'node src/bot.js' each) ---"
for c in comisio-telegram-bot-staging comisio-telegram-bot-prod; do
  echo "[$c]"
  docker top "$c" 2>/dev/null || echo "  (container not found / not running)"
  echo
done

echo "--- 3. STRAY manual bot processes OUTSIDE Docker (expected: NONE) ---"
# Match a manual 'node .../src/bot.js' or 'npm start' for the telegram bot, on the host.
STRAY="$(ps aux 2>/dev/null | grep -E 'node .*src/bot\.js|telegram-bot.*npm (run )?start|npm (run )?start.*telegram-bot' | grep -v grep || true)"
if [ -n "$STRAY" ]; then
  echo "!! UNSAFE: manual bot process(es) found OUTSIDE Docker:"
  echo "$STRAY"
  echo
  echo "   These are a SECOND poller for the bot token → TELEGRAM_409 + duplicate replies."
  echo "   Action (manual, owner decision): identify the PID above and stop it, e.g.:  kill <PID>"
  echo "   The bot must run ONLY via the managed Docker containers."
else
  echo "OK: no stray manual node/npm bot process found on the host."
fi
echo

echo "--- 4. Reminders ---"
echo "  - staging token (@rielt_crm_bot) and prod token (@Comisio_bot) MUST differ."
echo "  - webhook should be empty (polling mode): getWebhookInfo \"url\" == \"\"."
echo "  - check fresh logs for TELEGRAM_409:  docker logs --since 5m comisio-telegram-bot-staging"
echo "  - this script NEVER kills processes and NEVER prints tokens."

exit 0
