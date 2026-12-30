const trim = (value) => value?.trim().replace(/\/+$/, '')

export const apiBaseUrl = trim(import.meta.env.VITE_API_BASE_URL) || '/api/v1'
export const socketUrl =
  trim(import.meta.env.VITE_SOCKET_URL) ||
  (apiBaseUrl.startsWith('https://') || apiBaseUrl.startsWith('http://')
    ? new URL(apiBaseUrl).origin
    : undefined)
