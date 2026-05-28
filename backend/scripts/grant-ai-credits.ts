/**
 * Grant Comisio Coins (AI credits) to a user for the current billing period.
 * Uses grantMonthlyCredits() — atomic upsert + ledger row. Safe to re-run.
 *
 * Usage (local dev, from backend/):
 *   npx ts-node scripts/grant-ai-credits.ts <email> [plan]
 *
 * Examples:
 *   npx ts-node scripts/grant-ai-credits.ts samir@example.com pro
 *   npx ts-node scripts/grant-ai-credits.ts demo@bieltcrm.ru trial
 *
 * Plans:  free=0  trial=100  pro=250  business=1000
 *
 * From Coolify container terminal:
 *   node /app/backend/dist/scripts/grant-ai-credits.js <email> [plan]
 */
import prisma from '../src/utils/prisma'
import { grantMonthlyCredits, PLAN_MONTHLY_CREDITS } from '../src/services/ai-credits.service'

async function main() {
  const [email, plan = 'pro'] = process.argv.slice(2)

  if (!email) {
    console.error('Usage: grant-ai-credits.ts <email> [plan]')
    console.error(`Plans: ${Object.entries(PLAN_MONTHLY_CREDITS).map(([k, v]) => `${k}=${v}`).join('  ')}`)
    process.exit(1)
  }

  const validPlans = Object.keys(PLAN_MONTHLY_CREDITS)
  if (!validPlans.includes(plan)) {
    console.error(`Unknown plan: "${plan}". Valid plans: ${validPlans.join(', ')}`)
    process.exit(1)
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    console.error(`User not found: ${email}`)
    process.exit(1)
  }

  const now = new Date()
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)

  await grantMonthlyCredits(user.id, plan, periodStart, periodEnd)

  const credits = PLAN_MONTHLY_CREDITS[plan]
  console.log(`✓ Granted ${credits} Comisio Coins to ${email} (id: ${user.id})`)
  console.log(`  Plan:   ${plan}`)
  console.log(`  Period: ${periodStart.toISOString().slice(0, 10)} → ${periodEnd.toISOString().slice(0, 10)}`)
  console.log(`  Ledger: monthly_grant row written to ai_usage_ledger`)
  console.log(`  Verify: /ai_balance → ${credits} / ${credits}`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(() => prisma.$disconnect())
