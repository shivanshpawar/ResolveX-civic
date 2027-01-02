import rateLimit from 'express-rate-limit'
import { Router } from 'express'
import { login, logout, me, refresh, register, session } from '../controllers/auth.controller.js'
import { validate } from '../middleware/validate.js'
import { loginSchema, registerSchema } from '../validators/auth.validator.js'
import { optionalAuth, requireAuth } from '../middleware/auth.js'

const router = Router()

const throttle = (limit, skipSuccessfulRequests) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many attempts. Try again later.' },
  })

router.post('/register', throttle(10, false), validate(registerSchema), register)
router.post('/login', throttle(20, true), validate(loginSchema), login)
router.post('/refresh', refresh)
router.post('/logout', logout)
router.post('/session', optionalAuth, session)
router.get('/me', requireAuth, me)

export default router
