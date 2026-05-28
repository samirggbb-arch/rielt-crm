import prisma from './prisma'

export async function assertClientOwned(clientId: string, userId: string) {
  const row = await prisma.client.findFirst({ where: { id: clientId, userId }, select: { id: true } })
  if (!row) throw new Error('CLIENT_NOT_OWNED')
}

export async function assertPropertyOwned(propertyId: string, userId: string) {
  const row = await prisma.property.findFirst({ where: { id: propertyId, userId }, select: { id: true } })
  if (!row) throw new Error('PROPERTY_NOT_OWNED')
}

export async function assertDealOwned(dealId: string, userId: string) {
  const row = await prisma.deal.findFirst({ where: { id: dealId, userId }, select: { id: true } })
  if (!row) throw new Error('DEAL_NOT_OWNED')
}

export async function resolveOwnedClientId(
  clientId: string | null | undefined,
  userId: string,
): Promise<string | null> {
  if (!clientId) return null
  await assertClientOwned(clientId, userId)
  return clientId
}

export async function resolveOwnedPropertyId(
  propertyId: string | null | undefined,
  userId: string,
): Promise<string | null> {
  if (!propertyId) return null
  await assertPropertyOwned(propertyId, userId)
  return propertyId
}
