import jwt from 'jsonwebtoken'
import { randomUUID, createHash } from 'node:crypto'
import env from '../config/env.js'

export const tokenHash = (token) => createHash('sha256').update(token).digest('hex')
const now = () => Math.floor(Date.now() / 1000)

export function signRefreshToken(sub, sid, expiresAt) {
  return jwt.sign(
    {
      sub,
      sid,
      kind: 'refresh',
      ...(expiresAt ? { exp: Math.floor(expiresAt.getTime() / 1000) } : {}),
    },
    env.jwtRefreshSecret,
    {
      algorithm: 'HS256',
      jwtid: randomUUID(),
      ...(expiresAt ? {} : { expiresIn: env.jwtRefreshExpires }),
    },
  )
}
export function signAccessToken(sub, sid, expiresAt) {
  const exp = Math.min(now() + env.accessSeconds, Math.floor(expiresAt.getTime() / 1000))
  return jwt.sign({ sub, sid, kind: 'access', exp }, env.jwtAccessSecret, {
    algorithm: 'HS256',
    jwtid: randomUUID(),
  })
}
function verify(token, secret, kind) {
  if (typeof token !== 'string' || token.length > 4096) return null
  try {
    const data = jwt.verify(token, secret, { algorithms: ['HS256'] })
    if (
      data.kind !== kind ||
      typeof data.sid !== 'string' ||
      typeof data.sub !== 'string' ||
      !data.jti ||
      !Number.isInteger(data.exp)
    )
      return null
    return data
  } catch {
    return null
  }
}
export const verifyAccessToken = (token) => verify(token, env.jwtAccessSecret, 'access')
export const verifyRefreshToken = (token) => verify(token, env.jwtRefreshSecret, 'refresh')
