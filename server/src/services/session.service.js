import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import User from '../models/User.js'
import Session from '../models/Session.js'
import ApiError from '../utils/ApiError.js'
import env from '../config/env.js'
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  tokenHash,
} from '../utils/tokens.js'

const cookies = {
  httpOnly: true,
  path: '/',
  sameSite: env.cookieSameSite,
  secure: env.nodeEnv === 'production' || env.cookieSameSite === 'none',
  partitioned: env.cookieSameSite === 'none',
}
const overlapMs = 3000
const active = (sid, userId) => ({
  _id: sid,
  userId,
  revokedAt: null,
  expiresAt: { $gt: new Date() },
})

function issueCookies(res, session, refresh) {
  const access = signAccessToken(String(session.userId), session.id, session.expiresAt)
  res.cookie('accessToken', access, {
    ...cookies,
    expires: new Date(jwt.decode(access).exp * 1000),
  })
  res.cookie('refreshToken', refresh, { ...cookies, expires: session.expiresAt })
}

export function clearSessionCookies(res) {
  for (const name of ['accessToken', 'refreshToken']) res.clearCookie(name, cookies)
}

export async function startSession(user, res) {
  const sid = randomUUID()
  const refresh = signRefreshToken(user.id, sid)
  const session = await Session.create({
    _id: sid,
    userId: user._id,
    version: user.sessionVersion ?? 0,
    refreshHash: tokenHash(refresh),
    expiresAt: new Date(jwt.decode(refresh).exp * 1000),
  })
  issueCookies(res, session, refresh)
}

export async function sessionUser(sid, sub) {
  const record = await Session.findOne(active(sid, sub)).lean()
  if (!record) return null
  const user = await User.findById(sub).select('+sessionVersion')
  if (!user || (user.sessionVersion ?? 0) !== record.version) return null
  if (user.suspended) throw new ApiError(403, 'Account suspended')
  return user
}

export async function authenticate(token) {
  const data = verifyAccessToken(token)
  if (!data) return null
  const user = await sessionUser(data.sid, data.sub)
  return user ? { user, sid: data.sid, expiresAt: data.exp * 1000 } : null
}

export async function revokeSession(io, sid, sub) {
  await Session.updateOne(
    { _id: sid, userId: sub, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  )
  io?.in('session:' + sid).disconnectSockets(true)
}

// The version is incremented with the account write. Old sessions fail even if cleanup fails.
export async function revokeEarlierSessions(io, user, suspended = false) {
  const room = io?.in('user:' + user.id)
  if (suspended) room?.emit('account:suspended')
  room?.disconnectSockets(true)
  await Session.updateMany(
    { userId: user._id, version: { $lt: user.sessionVersion }, revokedAt: null },
    { $set: { revokedAt: new Date() } },
  )
}

export async function replacePassword(user, passwordHash, io, updates = {}) {
  const changed = await User.findOneAndUpdate(
    { _id: user._id, passwordHash: user.passwordHash },
    { $set: { ...updates, passwordHash }, $inc: { sessionVersion: 1 } },
    { returnDocument: 'after' },
  ).select('+sessionVersion')
  if (!changed) throw new ApiError(409, 'Credentials changed. Sign in again.')
  await revokeEarlierSessions(io, changed)
}

export async function rotateSession(req, res) {
  const token = req.cookies?.refreshToken
  const claims = verifyRefreshToken(token)
  if (!claims) return null
  const { sid, sub } = claims
  const user = await sessionUser(sid, sub)
  if (!user) return null
  const hash = tokenHash(token)
  const next = signRefreshToken(sub, sid, new Date(claims.exp * 1000))
  const winner = await Session.findOneAndUpdate(
    { ...active(sid, sub), refreshHash: hash },
    { $set: { refreshHash: tokenHash(next), previousHash: hash, rotatedAt: new Date() } },
    { returnDocument: 'after' },
  )
  if (winner) {
    issueCookies(res, winner, next)
    return user
  }
  // A losing tab receives no credentials and cannot overwrite the winning cookies.
  const collision = await Session.exists({
    ...active(sid, sub),
    previousHash: hash,
    rotatedAt: { $gt: new Date(Date.now() - overlapMs) },
  })
  if (collision) throw new ApiError(409, 'Session refreshed elsewhere. Retry with current cookies.')
  await revokeSession(req.app.get('io'), sid, sub)
  return null
}

export async function endSession(req, res) {
  const claims =
    verifyRefreshToken(req.cookies?.refreshToken) ||
    verifyAccessToken(
      req.cookies?.accessToken || req.headers.authorization?.replace(/^Bearer /, ''),
    )
  if (claims) await revokeSession(req.app.get('io'), claims.sid, claims.sub)
  clearSessionCookies(res)
}
