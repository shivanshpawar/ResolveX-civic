import jwt from 'jsonwebtoken'
import bcrypt from 'bcryptjs'
import { StatusCodes } from 'http-status-codes'
import env from '../config/env.js'
import User from '../models/User.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/tokens.js'

const isProd = env.nodeEnv === 'production'

function tokenCookieOptions(token) {
  return {
    httpOnly: true,
    path: '/',
    sameSite: env.cookieSameSite,
    secure: isProd || env.cookieSameSite === 'none',
    partitioned: env.cookieSameSite === 'none',
    ...(token ? { expires: new Date(jwt.decode(token).exp * 1000) } : {}),
  }
}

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

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await User.create({ fullName, email: email.toLowerCase(), passwordHash })

  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role })
  const refreshToken = signRefreshToken({ sub: user._id.toString() })

  res.cookie('accessToken', accessToken, tokenCookieOptions(accessToken))
  res.cookie('refreshToken', refreshToken, tokenCookieOptions(refreshToken))

  return res.status(StatusCodes.CREATED).json({ success: true, data: authPayload(user) })
})

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validated.body
  const user = await User.findOne({ email: email.toLowerCase() })
  if (!user) throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid email or password')

  const isMatch = await bcrypt.compare(password, user.passwordHash)
  if (!isMatch) throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid email or password')
  if (user.suspended)
    throw new ApiError(StatusCodes.FORBIDDEN, 'Account suspended. Contact support.')

  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role })
  const refreshToken = signRefreshToken({ sub: user._id.toString() })

  res.cookie('accessToken', accessToken, tokenCookieOptions(accessToken))
  res.cookie('refreshToken', refreshToken, tokenCookieOptions(refreshToken))

  return res.json({ success: true, data: authPayload(user) })
})

async function restoreSession(token, res) {
  if (!token) return null
  let payload
  try {
    payload = verifyRefreshToken(token)
  } catch {
    return null
  }
  const user = await User.findById(payload.sub)
  if (!user) return null
  if (user.suspended) throw new ApiError(StatusCodes.FORBIDDEN, 'Account suspended')

  const accessToken = signAccessToken({ sub: user._id.toString(), role: user.role })
  res.cookie('accessToken', accessToken, tokenCookieOptions(accessToken))
  return user
}

// A visitor with no session is an expected result when loading public pages.
export const session = asyncHandler(async (req, res) => {
  const user = req.user || (await restoreSession(req.cookies?.refreshToken, res))
  return res.json({ success: true, data: user ? authPayload(user) : null })
})

export const refresh = asyncHandler(async (req, res) => {
  const user = await restoreSession(req.cookies?.refreshToken, res)
  if (!user) throw new ApiError(StatusCodes.UNAUTHORIZED, 'Invalid or missing refresh token')
  return res.json({ success: true })
})

export const me = asyncHandler(async (req, res) => {
  return res.json({ success: true, data: authPayload(req.user) })
})

export const logout = asyncHandler((_req, res) => {
  const clearOpts = tokenCookieOptions()
  res.clearCookie('accessToken', clearOpts)
  res.clearCookie('refreshToken', clearOpts)
  return res.json({ success: true, message: 'Logged out' })
})
