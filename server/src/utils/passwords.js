import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import bcrypt from 'bcryptjs'
import ApiError from './ApiError.js'

const derive = promisify(scrypt)
const params = { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }
const scheme = 'scrypt-v1'
let active = 0

// Bound the memory used by simultaneous password checks independently of IP quotas.
async function key(password, salt) {
  if (active >= 3) throw new ApiError(503, 'Sign-in is busy. Try again shortly.')
  active++
  try {
    return await derive(password, salt, 64, params)
  } finally {
    active--
  }
}

export async function hashPassword(password) {
  if (!password?.isWellFormed() || password.length < 8 || password.length > 128)
    throw new ApiError(400, 'Use a valid password of 8 to 128 characters')
  const salt = randomBytes(16)
  const hash = await key(password, salt)
  return [scheme, salt.toString('hex'), hash.toString('hex')].join('$')
}

export async function checkPassword(password, stored) {
  if (!password?.isWellFormed() || password.length > 1024) return false
  if (stored.startsWith('$2')) {
    // A full 72-byte input might be the truncated prefix of a longer password.
    // Only an independently verified reset can resolve that ambiguity.
    if (Buffer.byteLength(password, 'utf8') >= 72) return false
    return bcrypt.compare(password, stored)
  }
  const [type, salt, digest] = stored.split('$')
  if (type !== scheme || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{128}$/.test(digest))
    return false
  return timingSafeEqual(await key(password, Buffer.from(salt, 'hex')), Buffer.from(digest, 'hex'))
}
