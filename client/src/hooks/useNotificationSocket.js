import { useEffect } from 'react'
import { toast } from 'react-toastify'
import useAuthStore from '../store/authStore'
import useNotifStore from '../store/notifStore'

function showNotificationToast(notification) {
  const message =
    notification?.payload?.message || notification?.type?.replace(/_/g, ' ') || 'New notification'
  const options = { autoClose: 5000, ...(notification?._id ? { toastId: notification._id } : {}) }

  if (notification?.type === 'issue_deleted') {
    toast.warn(message, options)
    return
  }
  if (notification?.type === 'issue_comment' || notification?.type === 'issue_upvote') {
    toast.success(message, options)
    return
  }
  toast.info(message, options)
}

export function useNotificationSocket() {
  const userId = useAuthStore((state) => state.user?.id)
  const pushNotification = useNotifStore((state) => state.push)

  useEffect(() => {
    if (!userId) return

    let cancelled = false
    let socket
    const handleNotification = (notification) => {
      if (notification.type === 'account_role_changed') useAuthStore.getState().init()
      pushNotification(notification)
      showNotificationToast(notification)
    }

    const onSuspended = () => useAuthStore.getState().setUser(null)
    const refresh = () => useNotifStore.getState().fetch()
    import('../socket/index')
      .then(({ connectSocket }) => {
        if (cancelled) return
        socket = connectSocket()
        socket.on('connect', refresh)
        socket.on('account:suspended', onSuspended)
        socket.on('notification:new', handleNotification)
      })
      .catch(() => {
        // Notifications are also available over HTTP.
      })

    return () => {
      cancelled = true
      socket?.off('notification:new', handleNotification)
      socket?.off('connect', refresh)
      socket?.off('account:suspended', onSuspended)
      socket?.disconnect()
      useNotifStore.getState().reset()
    }
  }, [userId, pushNotification])
}
