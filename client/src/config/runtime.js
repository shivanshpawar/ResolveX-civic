const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

function isLoopbackUrl(value) {
  try {
    return loopbackHosts.has(new URL(value).hostname)
  } catch {
    return false
  }
}

function trimTrailingSlash(value) {
  return value?.trim().replace(/\/+$/, '')
}

function configuredUrl(name, fallback) {
  const value = trimTrailingSlash(import.meta.env[name])
  if (!value || (import.meta.env.PROD && isLoopbackUrl(value))) return fallback
  return value
}

// Production uses same-origin requests so HttpOnly cookies remain first-party.
export const apiBaseUrl = configuredUrl('VITE_API_BASE_URL', '/api/v1')
export const socketUrl = configuredUrl('VITE_SOCKET_URL', '')
