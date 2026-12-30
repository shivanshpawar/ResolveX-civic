import { create } from 'zustand'
import { notifApi } from '../api/index'

let generation = 0
const useNotifStore = create((set) => ({
  notifs: [],
  unread: 0,

  reset: () => {
    generation++
    set({ notifs: [], unread: 0 })
  },
  fetch: async () => {
    const version = generation
    try {
      const r = await notifApi.list()
      if (version !== generation) return
      set({ notifs: r.data.data, unread: r.data.meta?.unreadCount ?? 0 })
    } catch {
      // Notifications are non-critical and can be retried on the next visit or socket update.
    }
  },

  markRead: async (id) => {
    try {
      await notifApi.markRead(id)
      set((s) => ({
        notifs: s.notifs.map((n) => (n._id === id ? { ...n, read: true } : n)),
        unread: s.notifs.some((n) => n._id === id && !n.read)
          ? Math.max(0, s.unread - 1)
          : s.unread,
      }))
    } catch {
      // Preserve the current notification state if the acknowledgement fails.
    }
  },

  markAll: async () => {
    try {
      await notifApi.markAllRead()
      set((s) => ({ notifs: s.notifs.map((n) => ({ ...n, read: true })), unread: 0 }))
    } catch {
      // Preserve the current notification state if the bulk acknowledgement fails.
    }
  },

  // Called by socket when a new notification arrives
  push: (notif) =>
    set((s) =>
      s.notifs.some((n) => n._id === notif._id)
        ? s
        : {
            notifs: [notif, ...s.notifs].slice(0, 50),
            unread: s.unread + 1,
          },
    ),

  // Remove a notification from local state (after auto-TTL or manual dismiss)
  remove: (id) =>
    set((s) => ({
      notifs: s.notifs.filter((n) => n._id !== id),
    })),
}))

export default useNotifStore
