/**
 * DEMO-SEED-DATA-1 — safe, idempotent demo dataset for the Comisio CRM demo env.
 *
 * Creates a realistic Kazan realtor dataset: clients → properties → deals → tasks →
 * showings, so every CRM screen looks alive for a first realtor/agency demo.
 *
 * SAFETY:
 *   - Refuses to run unless DEMO_SEED_ALLOW=1.
 *   - Refuses if NODE_ENV=production, or DATABASE_URL is not a local DB, or looks prod.
 *   - NEVER deletes / truncates / resets. Idempotent via stable `demo-*` ids + upsert.
 *   - Prints the target DB host/name MASKED (no credentials).
 *
 * Usage (local dev, from backend/):
 *   DEMO_SEED_ALLOW=1 npm run seed:demo
 *   (or: DEMO_SEED_ALLOW=1 npx ts-node scripts/seed-demo-data.ts)
 */
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

// ── Safety: confirm a non-prod, local target before doing anything ──────────────
function assertSafeTarget() {
  const url = process.env.DATABASE_URL || ''
  const host = (url.match(/@([^/:]+)/)?.[1] || '').toLowerCase()
  const dbName = (url.match(/\/([^/?]+)(\?|$)/)?.[1] || '').toLowerCase()
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')
  const looksProd =
    process.env.NODE_ENV === 'production' ||
    /comisio|prod|staging|evometr|amazonaws|supabase|render\.com|neon\.tech/.test(url)

  console.log(`[seed-demo] target DB: ${host || '?'}/${dbName || '?'} (NODE_ENV=${process.env.NODE_ENV || 'unset'})`)

  if (process.env.DEMO_SEED_ALLOW !== '1') {
    throw new Error('Refusing: set DEMO_SEED_ALLOW=1 to run the demo seed.')
  }
  if (!isLocal || looksProd) {
    throw new Error(`Refusing: DATABASE_URL is not a safe local dev DB (host=${host}). NEVER seed prod/staging.`)
  }
}

const DAY = 86_400_000
const at = (offsetDays: number, hour = 11, min = 0) => {
  const d = new Date(Date.now() + offsetDays * DAY)
  d.setHours(hour, min, 0, 0)
  return d
}

async function main() {
  assertSafeTarget()

  // Demo user (reused across runs).
  const password = await bcrypt.hash('Demo1234', 12)
  const user = await prisma.user.upsert({
    where: { email: 'demo@bieltcrm.ru' },
    update: { fullName: 'Демо Риэлтор', companyName: 'АН Надёжность (Казань)' },
    create: { fullName: 'Демо Риэлтор', email: 'demo@bieltcrm.ru', companyName: 'АН Надёжность (Казань)', password },
  })
  const uid = user.id

  // ── Clients (6) ───────────────────────────────────────────────────────────────
  const clients = [
    { id: 'demo-client-1', fullName: '[DEMO] Алмаз Хайруллин', phone: '+7 (917) 100-10-01', email: 'almaz.demo@example.com', status: 'Hot',    budget: 9_500_000,  notes: '[DEMO] Ищет 2к рядом с центром, ипотека одобрена' },
    { id: 'demo-client-2', fullName: '[DEMO] Гульнара Сафина',  phone: '+7 (927) 200-20-02', email: 'gulnara.demo@example.com', status: 'Warm', budget: 6_200_000,  notes: '[DEMO] Рассматривает новостройки в Ново-Савиновском' },
    { id: 'demo-client-3', fullName: '[DEMO] Тимур Закиров',    phone: '+7 (937) 300-30-03', email: 'timur.demo@example.com',   status: 'Hot',  budget: 70_000,     notes: '[DEMO] Аренда 2к до 70 тыс/мес, центр' },
    { id: 'demo-client-4', fullName: '[DEMO] Регина Мифтахова', phone: '+7 (905) 400-40-04', email: 'regina.demo@example.com',  status: 'Cold', budget: 4_800_000,  notes: '[DEMO] Пока присматривается' },
    { id: 'demo-client-5', fullName: '[DEMO] ООО «КазСтройИнвест»', phone: '+7 (843) 500-50-05', email: 'office.demo@example.com', status: 'Warm', budget: 35_000_000, notes: '[DEMO] Коммерческое помещение под офис, 150+ м²' },
    { id: 'demo-client-6', fullName: '[DEMO] Айрат Нуриев',     phone: '+7 (917) 600-60-06', email: 'airat.demo@example.com',   status: 'Closed', budget: 12_000_000, notes: '[DEMO] Сделка закрыта — 3к на Чистопольской' },
  ]
  for (const c of clients) {
    await prisma.client.upsert({ where: { id: c.id }, update: { ...c, userId: uid }, create: { ...c, userId: uid } })
  }

  // ── Properties (7): residential / rent / commercial ─────────────────────────────
  const properties = [
    { id: 'demo-prop-1', title: '[DEMO] 2к, ул. Чистопольская, 20', type: 'apartment',  address: '[DEMO] Казань, ул. Чистопольская, 20', price: 8_900_000,  area: 62, rooms: 2, floor: 7,  totalFloors: 16, status: 'active',   listingCategory: 'residential', description: '[DEMO] Ремонт, рядом метро «Козья слобода»' },
    { id: 'demo-prop-2', title: '[DEMO] 3к, ул. Баумана, 44',      type: 'apartment',  address: '[DEMO] Казань, ул. Баумана, 44',       price: 14_500_000, area: 88, rooms: 3, floor: 4,  totalFloors: 9,  status: 'reserved', listingCategory: 'residential', description: '[DEMO] Историч. центр, высокие потолки' },
    { id: 'demo-prop-3', title: '[DEMO] Студия, ЖК «Салават Купере»', type: 'apartment', address: '[DEMO] Казань, ул. Дубравная, 28',   price: 4_600_000,  area: 28, rooms: 1, floor: 12, totalFloors: 19, status: 'active',   listingCategory: 'residential', description: '[DEMO] Новостройка, сдача в этом году' },
    { id: 'demo-prop-4', title: '[DEMO] Аренда 2к, ул. Мусина, 61', type: 'apartment', address: '[DEMO] Казань, ул. Мусина, 61',        price: 55_000,     area: 54, rooms: 2, floor: 5,  totalFloors: 10, status: 'active',   listingCategory: 'rent',        description: '[DEMO] Сдаётся, 55 тыс/мес, мебель' },
    { id: 'demo-prop-5', title: '[DEMO] Аренда 1к, ул. Декабристов, 2', type: 'apartment', address: '[DEMO] Казань, ул. Декабристов, 2', price: 38_000, area: 36, rooms: 1, floor: 3,  totalFloors: 12, status: 'reserved', listingCategory: 'rent',        description: '[DEMO] Занято до конца месяца' },
    { id: 'demo-prop-6', title: '[DEMO] Офис 160 м², ул. Петербургская', type: 'commercial', address: '[DEMO] Казань, ул. Петербургская, 50', price: 32_000_000, area: 160, rooms: null, floor: 1, totalFloors: 5, status: 'active', listingCategory: 'commercial', description: '[DEMO] 1 этаж, отд. вход, парковка' },
    { id: 'demo-prop-7', title: '[DEMO] Торговое помещение 90 м²',  type: 'commercial', address: '[DEMO] Казань, пр. Победы, 100',     price: 18_000_000, area: 90, rooms: null, floor: 1, totalFloors: 1, status: 'active', listingCategory: 'commercial', description: '[DEMO] Высокий трафик, под ритейл' },
  ]
  for (const p of properties) {
    await prisma.property.upsert({ where: { id: p.id }, update: { ...p, userId: uid }, create: { ...p, userId: uid } })
  }

  // ── Deals (5): link client + property, varied stages/types ─────────────────────
  const deals = [
    { id: 'demo-deal-1', title: '[DEMO] Покупка 2к для Алмаза',      dealType: 'purchase',   status: 'viewing',     stage: 'viewing',     budget: 8_900_000,  clientId: 'demo-client-1', propertyId: 'demo-prop-1', notes: '[DEMO] Назначен показ' },
    { id: 'demo-deal-2', title: '[DEMO] Аренда 2к для Тимура',       dealType: 'rent',       status: 'negotiation', stage: 'negotiation', budget: 55_000,     clientId: 'demo-client-3', propertyId: 'demo-prop-4', notes: '[DEMO] Активная аренда, согласование условий' },
    { id: 'demo-deal-3', title: '[DEMO] Офис для КазСтройИнвест',    dealType: 'commercial', status: 'inquiry',     stage: 'inquiry',     budget: 32_000_000, clientId: 'demo-client-5', propertyId: 'demo-prop-6', notes: '[DEMO] Коммерческий интерес, ждём КП' },
    { id: 'demo-deal-4', title: '[DEMO] Новостройка для Гульнары',   dealType: 'purchase',   status: 'inquiry',     stage: 'inquiry',     budget: 4_600_000,  clientId: 'demo-client-2', propertyId: 'demo-prop-3', notes: '[DEMO] Подбор вариантов' },
    { id: 'demo-deal-5', title: '[DEMO] Закрыто: 3к на Баумана',     dealType: 'sale',       status: 'closed',      stage: 'closed',      budget: 14_500_000, clientId: 'demo-client-6', propertyId: 'demo-prop-2', notes: '[DEMO] Сделка закрыта' },
  ]
  for (const d of deals) {
    await prisma.deal.upsert({ where: { id: d.id }, update: { ...d, userId: uid }, create: { ...d, userId: uid } })
  }

  // ── Tasks (10): linked to deals/clients, mix of due dates/priorities/status ──────
  const tasks = [
    { id: 'demo-task-1',  title: '[DEMO] Позвонить Алмазу, подтвердить показ', priority: 'high',   status: 'open',        dueDate: at(0, 16),  dealId: 'demo-deal-1', clientId: 'demo-client-1' },
    { id: 'demo-task-2',  title: '[DEMO] Отправить подборку Гульнаре',         priority: 'medium', status: 'open',        dueDate: at(1, 12),  dealId: 'demo-deal-4', clientId: 'demo-client-2' },
    { id: 'demo-task-3',  title: '[DEMO] Подготовить КП по офису',             priority: 'high',   status: 'in_progress', dueDate: at(1, 18),  dealId: 'demo-deal-3', clientId: 'demo-client-5' },
    { id: 'demo-task-4',  title: '[DEMO] Согласовать условия аренды с Тимуром', priority: 'high',  status: 'open',        dueDate: at(-1, 11), dealId: 'demo-deal-2', clientId: 'demo-client-3' },
    { id: 'demo-task-5',  title: '[DEMO] Запросить документы по 2к Чистопольская', priority: 'medium', status: 'open',   dueDate: at(2, 10),  dealId: 'demo-deal-1', clientId: 'demo-client-1' },
    { id: 'demo-task-6',  title: '[DEMO] Follow-up после показа',              priority: 'medium', status: 'open',        dueDate: at(3, 15),  dealId: 'demo-deal-1', clientId: 'demo-client-1' },
    { id: 'demo-task-7',  title: '[DEMO] Перезвонить Регине через неделю',     priority: 'low',    status: 'open',        dueDate: at(5, 12),  dealId: null,          clientId: 'demo-client-4' },
    { id: 'demo-task-8',  title: '[DEMO] Подготовить договор аренды',          priority: 'high',   status: 'open',        dueDate: at(2, 14),  dealId: 'demo-deal-2', clientId: 'demo-client-3' },
    { id: 'demo-task-9',  title: '[DEMO] Согласовать показ офиса',             priority: 'medium', status: 'open',        dueDate: at(4, 13),  dealId: 'demo-deal-3', clientId: 'demo-client-5' },
    { id: 'demo-task-10', title: '[DEMO] Архив: подписан акт по сделке',       priority: 'low',    status: 'done',        dueDate: at(-4, 12), completedAt: at(-4, 13), dealId: 'demo-deal-5', clientId: 'demo-client-6' },
  ]
  for (const t of tasks) {
    await prisma.dealTask.upsert({ where: { id: t.id }, update: { ...t, userId: uid }, create: { ...t, userId: uid } })
  }

  // ── Showings (4): linked to deals, future-leaning ──────────────────────────────
  const showings = [
    { id: 'demo-showing-1', date: at(1, 17),  result: 'planned', dealId: 'demo-deal-1', address: '[DEMO] Казань, ул. Чистопольская, 20', notes: '[DEMO] Показ 2к Алмазу' },
    { id: 'demo-showing-2', date: at(2, 12),  result: 'planned', dealId: 'demo-deal-2', address: '[DEMO] Казань, ул. Мусина, 61',        notes: '[DEMO] Показ аренды Тимуру' },
    { id: 'demo-showing-3', date: at(3, 15),  result: 'planned', dealId: 'demo-deal-3', address: '[DEMO] Казань, ул. Петербургская, 50',  notes: '[DEMO] Осмотр офиса' },
    { id: 'demo-showing-4', date: at(-3, 16), result: 'completed', dealId: 'demo-deal-5', address: '[DEMO] Казань, ул. Баумана, 44',      notes: '[DEMO] Прошедший показ' },
  ]
  for (const s of showings) {
    await prisma.dealShowing.upsert({ where: { id: s.id }, update: { ...s, userId: uid }, create: { ...s, userId: uid } })
  }

  const counts = {
    clients: await prisma.client.count({ where: { userId: uid, id: { startsWith: 'demo-' } } }),
    properties: await prisma.property.count({ where: { userId: uid, id: { startsWith: 'demo-' } } }),
    deals: await prisma.deal.count({ where: { userId: uid, id: { startsWith: 'demo-' } } }),
    tasks: await prisma.dealTask.count({ where: { userId: uid, id: { startsWith: 'demo-' } } }),
    showings: await prisma.dealShowing.count({ where: { userId: uid, id: { startsWith: 'demo-' } } }),
  }
  console.log('[seed-demo] demo user: demo@bieltcrm.ru / Demo1234')
  console.log('[seed-demo] upserted (idempotent, [DEMO]-tagged):', JSON.stringify(counts))
}

main()
  .catch((e) => { console.error('[seed-demo] FAILED:', e instanceof Error ? e.message : e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
