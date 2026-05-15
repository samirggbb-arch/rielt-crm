#!/usr/bin/env bash
# Guards against accidental prisma db push on production databases.
# Usage: ./scripts/db-push-guard.sh [--force-dev]

set -euo pipefail

FORCE_DEV=false
for arg in "$@"; do
  [[ "$arg" == "--force-dev" ]] && FORCE_DEV=true
done

RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo ""
echo -e "${RED}╔══════════════════════════════════════════════════════╗${NC}"
echo -e "${RED}║  🚨  ВНИМАНИЕ: prisma db push ОПАСЕН ДЛЯ ПРОДА  🚨  ║${NC}"
echo -e "${RED}║                                                      ║${NC}"
echo -e "${RED}║  db push может удалить таблицы и данные без          ║${NC}"
echo -e "${RED}║  возможности восстановления!                          ║${NC}"
echo -e "${RED}║                                                      ║${NC}"
echo -e "${RED}║  Используй:                                          ║${NC}"
echo -e "${RED}║    npm run db:migrate -- --name <описание>           ║${NC}"
echo -e "${RED}╚══════════════════════════════════════════════════════╝${NC}"
echo ""

# Block on NODE_ENV=production
if [[ "${NODE_ENV:-}" == "production" ]]; then
  echo -e "${RED}ЗАБЛОКИРОВАНО: NODE_ENV=production${NC}"
  echo "prisma db push запрещён на продакшн-окружении."
  exit 1
fi

# Block on production host in DATABASE_URL
PROD_HOST="217.18.60.125"
if echo "${DATABASE_URL:-}" | grep -q "$PROD_HOST"; then
  echo -e "${RED}ЗАБЛОКИРОВАНО: DATABASE_URL указывает на продакшн-сервер ($PROD_HOST)${NC}"
  echo "prisma db push запрещён для продакшн-базы данных."
  exit 1
fi

# Allow only with explicit --force-dev flag
if [[ "$FORCE_DEV" != "true" ]]; then
  echo -e "${YELLOW}Для локальной разработки используй:${NC}"
  echo "  npm run db:migrate -- --name описание_изменения"
  echo ""
  echo "Если ТОЧНО знаешь что делаешь (dev-только):"
  echo "  ./scripts/db-push-guard.sh --force-dev && npx prisma db push"
  exit 1
fi

echo -e "${YELLOW}Продолжаем с --force-dev (только для локальной разработки)...${NC}"
