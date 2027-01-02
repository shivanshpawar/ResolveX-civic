import { StatusCodes } from 'http-status-codes'
import ApiError from '../utils/ApiError.js'
import { authenticate } from '../services/session.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'

function authorize(required) {
  return asyncHandler(async (req, _res, next) => {
    const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]
    const token = req.cookies?.accessToken || bearer
    let auth
    if (token) {
      try {
        auth = await authenticate(token)
      } catch (error) {
        if (required || error.statusCode !== 403) throw error
      }
    }
    if (auth) req.user = auth.user
    else if (required) throw new ApiError(401, 'Authentication required')
    return next()
  })
}
export const requireAuth = authorize(true)
export const optionalAuth = authorize(false)

export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new ApiError(StatusCodes.UNAUTHORIZED, 'Authentication required'))
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(StatusCodes.FORBIDDEN, 'Insufficient permissions'))
    }
    return next()
  }
}
