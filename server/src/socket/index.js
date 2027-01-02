import { Server } from 'socket.io'
import { currentMapRevision } from '../services/issue.service.js'
import { authenticate, sessionUser } from '../services/session.service.js'

export async function authorizedSubscriber(socket, roles) {
  const { uid, sid, expiresAt } = socket.data
  if (!uid) return false
  const user = expiresAt > Date.now() && (await sessionUser(sid, uid).catch(() => null))
  if (!user || expiresAt <= Date.now()) {
    socket.disconnect(true)
    return false
  }
  return socket.connected && (!roles || roles.includes(user.role))
}

export function setupSocket(io) {
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers.cookie?.match(/(?:^|;\s*)accessToken=([^;]+)/)?.[1]
      const auth = await authenticate(token)
      if (auth) socket.data = { uid: auth.user.id, sid: auth.sid, expiresAt: auth.expiresAt }
    } catch {
      // A failed check grants only anonymous, public access.
    }
    next()
  })

  io.on('connection', (socket) => {
    const { uid, sid, expiresAt } = socket.data
    if (uid) {
      socket.join(['user:' + uid, 'session:' + sid])
      const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, expiresAt - Date.now()))
      // A CLI password reset runs outside this process. Also check immediately before delivery.
      const check = setInterval(() => void authorizedSubscriber(socket), 30000)
      socket.once('disconnect', () => {
        clearTimeout(expiry)
        clearInterval(check)
      })
    } else socket.emit('session:anonymous')
    socket.on('map:join', (ack) => {
      socket.join('public-map')
      if (typeof ack === 'function') ack(currentMapRevision())
    })
    socket.on('map:leave', () => socket.leave('public-map'))

    // These are public invalidation and vote events. Never accept an arbitrary room name.
    let room
    socket.on('issue:join', (id, ack) => {
      const valid = typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id)
      if (valid) {
        if (room) socket.leave(room)
        room = 'issue:' + id.toLowerCase()
        socket.join(room)
      }
      if (typeof ack === 'function') ack(valid)
    })
    socket.on('issue:leave', (id) => {
      if (room && room === 'issue:' + id) socket.leave(room)
    })
  })
  return io
}

export function initSocket(httpServer, clientOrigins) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 16384,
    cors: { origin: clientOrigins, credentials: true },
    allowRequest: (req, allow) => {
      const origin = req.headers.origin
      allow(null, !origin || clientOrigins.includes(origin))
    },
    transports: ['websocket', 'polling'],
  })

  return setupSocket(io)
}
