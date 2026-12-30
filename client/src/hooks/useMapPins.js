import { useEffect, useState } from 'react'
import { issuesApi } from '../api'
import useAuthStore from '../store/authStore'

export function useMapPins() {
  const [pins, setPins] = useState(new Map())
  const [state, setState] = useState('loading')
  const [live, setLive] = useState(false)
  const [revision, reload] = useState(0)
  const userId = useAuthStore((s) => s.user?.id)

  useEffect(() => {
    let socket,
      disposed = false,
      controller,
      changes
    function apply(map, { issueId, pin }) {
      if (pin) map.set(issueId, pin)
      else map.delete(issueId)
    }
    function onChange(change) {
      if (changes) changes.push(change)
      else
        setPins((old) => {
          const next = new Map(old)
          apply(next, change)
          return next
        })
    }
    async function sync() {
      if (disposed) return
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      const next = new Map()
      changes = []
      setState('loading')
      try {
        let cursor, startRevision
        do {
          const { data } = await issuesApi.pins(cursor, signal)
          if (signal.aborted) return
          if (!cursor) startRevision = data.meta.revision
          for (const pin of data.data) next.set(pin._id, pin)
          cursor = data.meta.nextCursor
        } while (cursor)
        for (const change of changes) apply(next, change)
        changes = null
        setPins(next)
        setState('ready')
        return startRevision
      } catch {
        if (signal.aborted) return
        const pending = changes
        changes = null
        if (pending.length)
          setPins((old) => {
            const next = new Map(old)
            for (const change of pending) apply(next, change)
            return next
          })
        setState('error')
      }
    }
    // Load pins in parallel with sign-in and the socket handshake. Re-read if a change
    // occurred before we joined the room. During any read, live events are buffered.
    let snapshot = sync()
    let connection = 0
    function join() {
      const attempt = ++connection
      socket.timeout(5000).emit('map:join', async (error, roomRevision) => {
        if (error || disposed || !socket.connected || connection !== attempt) return
        setLive(true)
        const snapshotRevision = await snapshot
        if (disposed || !socket.connected || connection !== attempt) return
        if (!roomRevision || snapshotRevision !== roomRevision) snapshot = sync()
      })
    }
    function disconnected() {
      ++connection
      setLive(false)
    }
    setLive(false)
    import('../socket')
      .then(({ connectSocket }) => {
        if (disposed) return
        socket = connectSocket()
        socket.on('map:change', onChange)
        socket.on('connect', join)
        socket.on('disconnect', disconnected)
        if (socket.connected) join()
      })
      .catch(() => {
        if (!disposed) setLive(false)
      })
    return () => {
      disposed = true
      controller?.abort()
      if (socket?.connected) socket.emit('map:leave')
      socket?.off('map:change', onChange)
      socket?.off('connect', join)
      socket?.off('disconnect', disconnected)
      if (!userId) socket?.disconnect()
    }
  }, [userId, revision])
  return { pins, state, live, retry: () => reload((n) => n + 1) }
}
