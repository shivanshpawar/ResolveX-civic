import axios from 'axios'
import { apiBaseUrl } from '../config/runtime'

const BASE = apiBaseUrl

const api = axios.create({ baseURL: BASE, withCredentials: true, timeout: 75000 })

let refreshing = false
let queue = []
const flush = (err) => {
  queue.forEach(({ res, rej }) => (err ? rej(err) : res()))
  queue = []
}

api.interceptors.response.use(
  (r) => r,
  async (err) => {
    const orig = err.config
    if (err.response?.status === 401 && orig && !orig._retry && !orig.url?.includes('/auth/')) {
      orig._retry = true
      if (refreshing)
        return new Promise((res, rej) => queue.push({ res, rej })).then(() => api(orig))
      refreshing = true
      try {
        await axios.post(`${BASE}/auth/refresh`, {}, { withCredentials: true, timeout: 30000 })
        flush(null)
        return api(orig)
      } catch (e) {
        flush(e)
        if ([401, 403].includes(e.response?.status)) window.dispatchEvent(new Event('auth:expired'))
        return Promise.reject(e)
      } finally {
        refreshing = false
      }
    }
    return Promise.reject(err)
  },
)

export default api
