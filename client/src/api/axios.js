import axios from 'axios'
import { apiBaseUrl } from '../config/runtime'

const BASE = apiBaseUrl

const api = axios.create({ baseURL: BASE, withCredentials: true, timeout: 75000 })

// One browser request per refresh. Other tabs recheck the shared cookie after the winner.
let pending
export function sessionRequest({ fresh = false } = {}) {
  if (pending) return fresh ? pending.catch(() => {}).then(() => sessionRequest()) : pending
  const request = async () => {
    for (let i = 0; ; i++) {
      try {
        return await api.post('/auth/session', {}, { timeout: 30000 })
      } catch (error) {
        if (error.response?.status !== 409 || i >= 2) throw error
        await new Promise((resolve) => setTimeout(resolve, 250 * (i + 1)))
      }
    }
  }
  pending = (
    navigator.locks ? navigator.locks.request('resolvex-session', request) : request()
  ).finally(() => {
    pending = null
  })
  return pending
}

api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const orig = err.config
    if (err.response?.status !== 401 || !orig || orig._retry || orig.url?.includes('/auth/'))
      throw err
    orig._retry = true
    const result = await sessionRequest().catch((error) => {
      if ([401, 403].includes(error.response?.status))
        window.dispatchEvent(new Event('auth:expired'))
      throw error
    })
    if (!result.data.data) {
      window.dispatchEvent(new Event('auth:expired'))
      throw err
    }
    return api(orig)
  },
)
export default api
