/**
 * Reset a user's password directly in the database.
 *
 * Usage (local, pointing at prod DB):
 *   DATABASE_URL="postgresql://..." npx ts-node scripts/reset-password.ts <email> <newPassword>
 *
 * Or from Coolify container terminal:
 *   DATABASE_URL="$DATABASE_URL" node /app/backend/dist/scripts/reset-password.js <email> <newPassword>
 */
import bcrypt from 'bcryptjs'
import prisma from '../src/utils/prisma'

async function main() {
  const [email, newPassword] = process.argv.slice(2)

  if (!email || !newPassword) {
    console.error('Usage: reset-password.ts <email> <newPassword>')
    process.exit(1)
  }

  if (newPassword.length < 8) {
    console.error('Password must be at least 8 characters')
    process.exit(1)
  }

  const user = await prisma.user.findUnique({ where: { email } })
  if (!user) {
    console.error(`User not found: ${email}`)
    process.exit(1)
  }

  const hashed = await bcrypt.hash(newPassword, 12)
  await prisma.user.update({ where: { email }, data: { password: hashed } })

  console.log(`✓ Password updated for ${email} (id: ${user.id})`)
}

main()
  .catch((err) => { console.error(err); process.exit(1) })
  .finally(() => prisma.$disconnect())
