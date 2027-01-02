import { StatusCodes } from 'http-status-codes'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { checkPassword, hashPassword } from '../utils/passwords.js'
import { startSession, rotateSession, endSession } from '../services/session.service.js'

function authPayload(user) {
  return {
    id: user._id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    avatarUrl: user.avatarUrl,
    phone: user.phone,
    address: user.address,
    bio: user.bio,
    createdAt: user.createdAt,
  }
}

export const register = asyncHandler(async (req, res) => {
  const { fullName, email, password } = req.validated.body
  const existing = await User.findOne({ email: email.toLowerCase() })
  if (existing) throw new ApiError(StatusCodes.CONFLICT, 'Email already in use')

  const passwordHash = await hashPassword(password)
  const user = await User.create({ fullName, email: email.toLowerCase(), passwordHash })

  await startSession(user, res)
  return res.status(201).json({ success: true, data: authPayload(user) })
})

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validated.body
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    '+sessionVersion +passwordHash',
  )
  if (!user || !(await checkPassword(password, user.passwordHash)))
    throw new ApiError(401, 'Invalid email or password')
  if (user.suspended) throw new ApiError(403, 'Account suspended. Contact support.')
  // Only replace the hash that was actually verified. A concurrent reset wins.
  if (user.passwordHash.startsWith('$2') && password.length >= 8) {
    const changed = await User.updateOne(
      { _id: user._id, passwordHash: user.passwordHash },
      { $set: { passwordHash: await hashPassword(password) } },
    )
    if (!changed.matchedCount) throw new ApiError(401, 'Sign in again')
  }
  await startSession(user, res)
  return res.json({ success: true, data: authPayload(user) })
})

// A visitor with no session is an expected result when loading public pages.
export const session = asyncHandler(async (req, res) => {
  const user = req.user || (await rotateSession(req, res))
  return res.json({ success: true, data: user ? authPayload(user) : null })
})

export const refresh = asyncHandler(async (req, res) => {
  const user = await rotateSession(req, res)
  if (!user) throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or missing refresh token')
  return res.json({ success: true })
})

export const me = asyncHandler(async (req, res) => {
  return res.json({ success: true, data: authPayload(req.user) })
})

export const logout = asyncHandler(async (req, res) => {
  await endSession(req, res)
  return res.json({ success: true, message: 'Logged out' })
})
