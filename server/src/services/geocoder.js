import env from '../config/env.js'

const cache = new Map()
let availableAt = 0
// Single API instance. Skip lookups when busy so pinning never queues behind the provider.
export async function reverseLocation(lat, lng) {
  const key = lat.toFixed(5) + ',' + lng.toFixed(5)
  const cached = cache.get(key)
  if (cached?.expires > Date.now()) return cached.location
  if (!env.geocoder || Date.now() < availableAt) return null
  availableAt = Date.now() + 1100
  try {
    const url = new URL(env.geocoder)
    url.search = new URLSearchParams({ lat, lon: lng, format: 'json' })
    const response = await fetch(url, {
      headers: { 'User-Agent': `ResolveX/1.0 (+${env.clientUrl})`, 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(4500),
    })
    if (!response.ok) return null
    const { address: a, display_name: fallback } = await response.json()
    const parts = [
      a?.road,
      a?.suburb || a?.neighbourhood,
      a?.city || a?.town || a?.village,
      a?.state,
    ]
    const location = (parts.filter(Boolean).slice(0, 3).join(', ') || fallback || '').slice(0, 200)
    if (!location) return null
    if (cache.size >= 1000) cache.delete(cache.keys().next().value)
    cache.set(key, { location, expires: Date.now() + 86400000 })
    return location
  } catch {
    return null
  }
}
