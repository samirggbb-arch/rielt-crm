const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') || ''

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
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

function daysSince(value: string) {
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000))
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
        inline_keyboard: [
          [
            { text: '💬 Написать в TG', callback_data: `noop:${dealId}:tg` },
            { text: '📞 Позвонить', callback_data: `noop:${dealId}:call` },
          ],
          [{ text: '😴 Не беспокоить', callback_data: `noop:${dealId}:sleep` }],
        ],
      },
    }),
  })
  if (!res.ok) throw new Error(await res.text())
}

Deno.serve(async () => {
  if (!SUPABASE_URL || !SERVICE_KEY || !BOT_TOKEN) {
    return Response.json({ error: 'Missing env vars' }, { status: 500 })
  }

  const staleBefore = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const sentBefore = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const deals = await supabaseGet<Array<{
    id: string
    user_id: string
    title: string | null
    updated_at: string
    clients?: { full_name?: string | null } | null
  }>>(
    `deals?select=id,user_id,title,updated_at,clients(full_name)&pipeline_stage=eq.thinking&updated_at=lt.${encodeURIComponent(staleBefore)}&or=(follow_up_sent_at.is.null,follow_up_sent_at.lt.${encodeURIComponent(sentBefore)})`,
  )

  const userIds = [...new Set(deals.map((row) => row.user_id))]
  const connections = userIds.length
    ? await supabaseGet<Array<{ user_id: string; chat_id: string }>>(
      `telegram_connections?select=user_id,chat_id&is_active=eq.true&user_id=in.(${userIds.join(',')})`,
    )
    : []
  const chatByUser = new Map(connections.map((row) => [row.user_id, row.chat_id]))

  let sent = 0
  for (const deal of deals) {
    const chatId = chatByUser.get(deal.user_id)
    if (!chatId) continue
    await sendTelegram(
      chatId,
      `⏰ ${deal.clients?.full_name || 'Клиент'} молчит ${daysSince(deal.updated_at)} дней\nСделка: <b>${deal.title || 'Сделка'}</b>\n\nХочешь напомнить о себе?`,
      deal.id,
    )
    await supabasePatch(`deals?id=eq.${deal.id}`, { follow_up_sent_at: new Date().toISOString() })
    sent += 1
  }

  return Response.json({ sent })
})
