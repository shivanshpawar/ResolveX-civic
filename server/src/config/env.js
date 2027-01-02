import dotenv from 'dotenv'

dotenv.config({ quiet: true })

function clientOrigin(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value.replace(/\/$/, '')) {
    throw new Error('Client URLs must be HTTP(S) origins without paths, credentials or queries')
  }
  return url.origin
}

const cookieSameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase()
if (!['lax', 'strict', 'none'].includes(cookieSameSite)) {
  throw new Error('COOKIE_SAME_SITE must be one of: lax, strict, none')
}

// Older deployments may still specify 24h. Enforce the access lifetime cap here.
function accessLifetime(value = '15m') {
  const match = /^(\d+)([smhd])$/.exec(value)
  if (!match || !Number(match[1]))
    throw new Error('JWT_ACCESS_EXPIRES needs a positive duration such as 15m')
  return Math.min(900, Number(match[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[match[2]])
}

const publicUrl = process.env.CLIENT_URL?.trim()
const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 5000),
  host: process.env.HOST || '0.0.0.0',
  clientUrl: clientOrigin(publicUrl || 'http://localhost:5173'),
  trustProxyHops: Number(process.env.TRUST_PROXY_HOPS || 0),
  clientUrlExtra: process.env.CLIENT_URL_EXTRA || '',
  mongodbUri: process.env.MONGODB_URI,
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET,
  accessSeconds: accessLifetime(process.env.JWT_ACCESS_EXPIRES || '15m'),
  jwtRefreshExpires: process.env.JWT_REFRESH_EXPIRES || '7d',
  cookieSameSite,
  geocoder: process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org/reverse',
  imagekitPublicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  imagekitPrivateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  imagekitUrlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
}

env.clientOrigins = [
  ...new Set([
    env.clientUrl,
    ...env.clientUrlExtra
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
      .map(clientOrigin),
  ]),
]

export function assertRequiredEnv() {
  const missing = []
  if (!env.mongodbUri) missing.push('MONGODB_URI')
  if (!env.jwtAccessSecret) missing.push('JWT_ACCESS_SECRET')
  if (!env.jwtRefreshSecret) missing.push('JWT_REFRESH_SECRET')
  if (!env.imagekitPublicKey) missing.push('IMAGEKIT_PUBLIC_KEY')
  if (!env.imagekitPrivateKey) missing.push('IMAGEKIT_PRIVATE_KEY')
  if (!env.imagekitUrlEndpoint) missing.push('IMAGEKIT_URL_ENDPOINT')
  if (missing.length) {
    throw new Error(`Missing required env vars: ${missing.join(', ')}`)
  }
  if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535')
  }
  if (!Number.isSafeInteger(env.trustProxyHops) || env.trustProxyHops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer')
  }
  if (env.nodeEnv === 'production') {
    if (!publicUrl || env.clientOrigins.some((origin) => !origin.startsWith('https://'))) {
      throw new Error('Set CLIENT_URL and any extra client origins to their public HTTPS origins')
    }
    const secrets = [env.jwtAccessSecret, env.jwtRefreshSecret]
    if (secrets[0] === secrets[1] || secrets.some((s) => s.length < 32 || s.startsWith('<'))) {
      throw new Error('Use different random JWT secrets of at least 32 characters in production')
    }
    if (
      [env.mongodbUri, env.imagekitPublicKey, env.imagekitPrivateKey, env.imagekitUrlEndpoint].some(
        (s) => s.includes('<'),
      )
    ) {
      throw new Error('Replace example MongoDB and ImageKit settings before deployment')
    }
  }
}

export default env
