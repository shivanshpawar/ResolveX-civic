import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import rateLimit from 'express-rate-limit'
import mongoSanitize from 'express-mongo-sanitize'
import hpp from 'hpp'
import env from '../config/env.js'
import ApiError from '../utils/ApiError.js'

const allowedOrigins = new Set(env.clientOrigins)

// Log paths without query strings, referrers, cookies or request bodies.
morgan.token('request-path', (req) => req.originalUrl.split('?')[0])
export const commonMiddlewares = [
  helmet({
    frameguard: { action: 'deny' },
    strictTransportSecurity:
      env.nodeEnv === 'production' ? { maxAge: 31536000, includeSubDomains: false } : false,
    contentSecurityPolicy: {
      directives: {
        'connect-src': [
          "'self'",
          ...env.clientOrigins.flatMap((url) => [url, url.replace(/^http/, 'ws')]),
        ],
        'img-src': [
          "'self'",
          'data:',
          'blob:',
          'https://tile.openstreetmap.org',
          ...(env.imagekitUrlEndpoint ? [new URL(env.imagekitUrlEndpoint).origin] : []),
        ],
        'media-src': ["'self'", 'blob:'],
        'frame-ancestors': ["'none'"],
        'upgrade-insecure-requests': env.clientUrl.startsWith('https:') ? [] : null,
      },
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  }),
  morgan(':method :request-path :status :response-time ms'),
]

export const apiMiddlewares = [
  (_req, res, next) => {
    res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' })
    next()
  },
  cors({
    origin: (origin, cb) => {
      // Allow requests with no origin (mobile apps, curl, server-to-server)
      if (!origin) return cb(null, true)
      if (allowedOrigins.has(origin)) return cb(null, true)
      return cb(new ApiError(403, 'Origin not allowed'))
    },
    credentials: true,
  }),
  (req, res, next) => {
    if (
      env.cookieSameSite === 'none' &&
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      !req.headers.origin &&
      (req.cookies.accessToken || req.cookies.refreshToken)
    ) {
      return next(new ApiError(403, 'Origin required'))
    }
    next()
  },
  mongoSanitize(),
  hpp(),
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => ['/v1/health', '/v1/ready'].includes(req.path),
    message: { success: false, message: 'Too many requests. Please try again later.' },
  }),
]
