import { create } from 'zustand'
import { authApi } from '../api/index'

// A delayed bootstrap response must never overwrite a newer login or logout.
let authRevision = 0

const useAuthStore = create((set, get) => ({
  user: null,
  loading: true,
  init: async () => {
    const revision = authRevision
    try {
      const r = await authApi.me()
      if (revision === authRevision) set({ user: r.data.data, loading: false })
    } catch {
      if (revision === authRevision) set({ user: null, loading: false })
    }
  },
  login: async (creds) => {
    const r = await authApi.login(creds)
    authRevision += 1
    set({ user: r.data.data, loading: false })
    return r.data.data
  },
  register: async (d) => {
    const r = await authApi.register(d)
    authRevision += 1
    set({ user: r.data.data, loading: false })
    return r.data.data
  },
  logout: async () => {
    authRevision += 1
    set({ user: null, loading: false })
    await authApi.logout().catch(() => null)
  },
  setUser: (u) => {
    authRevision += 1
    set({ user: u, loading: false })
  },
  isAuth: () => !!get().user,
  isMod: () => ['admin', 'moderator'].includes(get().user?.role),
  isAdmin: () => get().user?.role === 'admin',
  isCitizen: () => get().user?.role === 'user',
}))

export default useAuthStore
