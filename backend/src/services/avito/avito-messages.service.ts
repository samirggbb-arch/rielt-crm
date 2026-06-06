import { supabase, toIsoOrNow } from './avito-shared'
import * as clientsService from '../clients.service'

// ingestIncomingMessage is webhook-driven and does its own account lookup
// via `avito_accounts.eq('avito_user_id', input.avitoUserId)` — it does NOT
// call `requireActiveAccount` or `avitoFetch`, so the DI factory pattern
// used by BL-203B/BL-204/BL-205 is not needed here. The 3-line wrapper in
// avito.service.ts is purely for back-compat + to keep the contract-test
// `export async function` count ≥ 10.

export type AvitoIncomingMessageInput = {
  avitoUserId: string
  chatId: string
  messageId: string
  propertyExternalId?: string | null
  propertyId?: string | null
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  customerEmail?: string | null
  text?: string | null
  sentAt?: string | null
}

async function findOrCreateClientForIncomingMessage(
  userId: string,
  input: AvitoIncomingMessageInput,
) {
  const sb = supabase()
  if (input.customerPhone) {
    const { data } = await sb
      .from('clients')
      .select('*')
      .eq('user_id', userId)
      .eq('phone', input.customerPhone)
      .maybeSingle()
    if (data) return data as Record<string, unknown>
  }

  const fullName = input.customerName?.trim() || 'Клиент с Авито'
  const client = await clientsService.createClient(userId, {
    fullName,
    phone: input.customerPhone || '+7 (000) 000-00-00',
    email: input.customerEmail || `avito-${input.customerId || input.chatId}@rieltcrm.local`,
    status: 'Warm',
    budget: null,
    notes:
      `Источник: Авито\nДиалог: ${input.chatId}\n${input.text ? `Сообщение: ${input.text}` : ''}`.trim(),
  })
  return { id: client.id, full_name: client.fullName }
}

export async function ingestIncomingMessage(input: AvitoIncomingMessageInput) {
  const sb = supabase()
  const { data: account, error: accountError } = await sb
    .from('avito_accounts')
    .select('*')
    .eq('avito_user_id', input.avitoUserId)
    .eq('is_active', true)
    .maybeSingle()
  if (accountError) throw accountError
  if (!account) throw new Error('AVITO_ACCOUNT_NOT_CONFIGURED')

  let publicationId: string | null = null
  let propertyId = input.propertyId ?? null

  if (!propertyId && input.propertyExternalId) {
    const { data: publication } = await sb
      .from('avito_publications')
      .select('id, property_id')
      .eq('account_id', account.id)
      .eq('external_item_id', input.propertyExternalId)
      .maybeSingle()
    publicationId = publication?.id ?? null
    propertyId = publication?.property_id ?? null
  }

  const client = await findOrCreateClientForIncomingMessage(account.user_id as string, input)
  const sentAt = toIsoOrNow(input.sentAt)

  const { data: conversation, error: conversationError } = await sb
    .from('avito_conversations')
    .upsert(
      {
        user_id: account.user_id,
        account_id: account.id,
        publication_id: publicationId,
        property_id: propertyId,
        client_id: client.id,
        avito_chat_id: input.chatId,
        avito_user_id: input.customerId ?? null,
        customer_name: input.customerName ?? null,
        customer_phone: input.customerPhone ?? null,
        customer_email: input.customerEmail ?? null,
        last_message_text: input.text ?? null,
        last_message_at: sentAt,
        unread_count: 1,
      },
      { onConflict: 'avito_chat_id' },
    )
    .select('*')
    .single()
  if (conversationError || !conversation)
    throw conversationError || new Error('AVITO_CONVERSATION_UPSERT_FAILED')

  const { error: messageError } = await sb.from('avito_messages').upsert(
    {
      user_id: account.user_id,
      conversation_id: conversation.id,
      external_message_id: input.messageId,
      direction: 'incoming',
      body: input.text ?? null,
      sent_at: sentAt,
      raw_payload: input,
    },
    { onConflict: 'external_message_id' },
  )
  if (messageError) throw messageError

  return { conversationId: conversation.id, clientId: client.id, propertyId }
}
