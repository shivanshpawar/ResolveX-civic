import { create } from 'zustand'
import { authApi } from '../api/index'

// A delayed bootstrap response must never overwrite a newer login or logout.
let authRevision = 0

async function verifiedUser(response, registered = false) {
  const user = (await authApi.session({ fresh: true })).data.data
  if (!user || user.id !== response.data.data.id) {
    throw new Error(
      (registered ? 'Account created. ' : '') +
        'The browser did not save this session. Allow site cookies or use a browser that supports partitioned cookies, then sign in.',
    )
  }
  return user
}

const useAuthStore = create((set, get) => ({
  user: null,
  loading: true,
  init: async () => {
    const revision = authRevision
    try {
      const r = await authApi.session()
      if (revision === authRevision) set({ user: r.data.data, loading: false })
    } catch {
      if (revision === authRevision) set({ user: null, loading: false })
    }
  },
  login: async (creds) => {
    const user = await verifiedUser(await authApi.login(creds))
    authRevision += 1
    set({ user, loading: false })
    return user
  },
  register: async (d) => {
    const user = await verifiedUser(await authApi.register(d), true)
    authRevision += 1
    set({ user, loading: false })
    return user
  },
  logout: async () => {
    await authApi.logout()
    get().setUser(null)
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
