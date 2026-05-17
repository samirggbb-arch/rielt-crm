/**
 * One-time script: backfill dealType for deals created before the dealType column existed.
 *
 * Heuristic:
 *   - stage IN (new_lead, call, thinking, documents, contract, move_in, rejected) → 'rent'
 *   - everything else stays 'purchase' (can be corrected manually in UI)
 *
 * Usage:
 *   DATABASE_URL="postgresql://..." npx ts-node scripts/fix-deal-types.ts
 *
 * Or from Coolify terminal:
 *   DATABASE_URL="$DATABASE_URL" node -e "$(cat << 'EOF'
 *   const {PrismaClient} = require('/app/backend/node_modules/@prisma/client');
 *   const p = new PrismaClient();
 *   const RENT_STAGES = ['new_lead','call','thinking','documents','contract','move_in','rejected'];
 *   p.deal.updateMany({ where: { stage: { in: RENT_STAGES }, dealType: 'purchase' }, data: { dealType: 'rent' } })
 *     .then(r => { console.log('Updated rent deals:', r.count); return p.$disconnect() })
 *   EOF
 *   )"
 */
import prisma from '../src/utils/prisma'

const RENT_STAGES = ['new_lead', 'call', 'thinking', 'documents', 'contract', 'move_in', 'rejected']

async function main() {
  const before = await prisma.deal.groupBy({ by: ['dealType'], _count: true })
  console.log('Before:', before)

  const rentFix = await prisma.deal.updateMany({
    where: { stage: { in: RENT_STAGES }, dealType: 'purchase' },
    data: { dealType: 'rent' },
  })
  console.log(`✓ Fixed ${rentFix.count} rent deals`)

  const after = await prisma.deal.groupBy({ by: ['dealType'], _count: true })
  console.log('After:', after)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(() => prisma.$disconnect())
