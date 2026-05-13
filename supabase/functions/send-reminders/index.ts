type ReminderRow = {
  id: string
  deal_id: string
  user_id: string
  scheduled_at: string
  deals?: {
    title?: string | null
    clients?: { full_name?: string | null } | null
    properties?: { address?: string | null } | null
  } | null
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || ''

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(new Date(value))
}

async function supabaseGet<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers })
  if (!res.ok) throw new Error(await res.text())
  return await res.json()
}

async function supabasePatch(path: string, body: unknown) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: 'PATCH',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(await res.text())
}

async function sendTelegram(chatId: string, text: string, dealId: string) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [[
          { text: '✅ Еду', callback_data: `reminder:${dealId}:drive` },
          { text: '❌ Перенести', callback_data: `post:${dealId}:reschedule` },
        ]],
      },
    }),
  })
  if (!res.ok) throw new Error(await res.text())
}

Deno.serve(async () => {
  if (!SUPABASE_URL || !SERVICE_KEY || !BOT_TOKEN) {
    return Response.json({ error: 'Missing env vars' }, { status: 500 })
  }

  const from = new Date(Date.now() + 25 * 60 * 1000).toISOString()
  const to = new Date(Date.now() + 35 * 60 * 1000).toISOString()
  const showings = await supabaseGet<ReminderRow[]>(
    `deal_showings?select=id,deal_id,user_id,scheduled_at,deals(title,clients(full_name),properties(address))&reminder_sent=eq.false&scheduled_at=gte.${encodeURIComponent(from)}&scheduled_at=lte.${encodeURIComponent(to)}`,
  )

  const userIds = [...new Set(showings.map((row) => row.user_id))]
  const connections = userIds.length
    ? await supabaseGet<Array<{ user_id: string; chat_id: string }>>(
      `telegram_connections?select=user_id,chat_id&is_active=eq.true&user_id=in.(${userIds.join(',')})`,
    )
    : []
  const chatByUser = new Map(connections.map((row) => [row.user_id, row.chat_id]))

  let sent = 0
  for (const showing of showings) {
    const chatId = chatByUser.get(showing.user_id)
    if (!chatId) continue

    await sendTelegram(
      chatId,
      `🔔 Показ через 30 минут\n\n<b>${showing.deals?.title || 'Сделка'}</b>\nКлиент: ${showing.deals?.clients?.full_name || 'клиент'}\nАдрес: ${showing.deals?.properties?.address || 'не указан'}\nВремя: ${formatDateTime(showing.scheduled_at)}`,
      showing.deal_id,
    )
    await supabasePatch(`deal_showings?id=eq.${showing.id}`, { reminder_sent: true })
    sent += 1
  }

  return Response.json({ sent })
})
