import jwt from 'jsonwebtoken'

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is required')
  return secret
}

export function signToken(payload: { userId: string; email?: string }, expiresIn = '7d') {
  return jwt.sign(payload, getJwtSecret(), { expiresIn, algorithm: 'HS256' } as jwt.SignOptions)
}

export function verifyToken(token: string): { userId: string; email?: string } {
  return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as { userId: string; email?: string }
}
