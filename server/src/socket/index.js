import { Server } from 'socket.io'
import { currentMapRevision } from '../services/issue.service.js'
import User from '../models/User.js'
import { verifyAccessToken } from '../utils/tokens.js'

export function setupSocket(io) {
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.cookie
          ?.split(';')
          .find((c) => c.trim().startsWith('accessToken='))
          ?.split('=')[1]

      if (token) {
        const payload = verifyAccessToken(token)
        const active = await User.exists({ _id: payload.sub, suspended: { $ne: true } })
        if (active) socket.userId = payload.sub
      }
    } catch {
      // unauthenticated socket — still allowed, just no userId
    }
    next()
  })

  io.on('connection', (socket) => {
    // Join user's private room for notifications
    if (socket.userId) {
      socket.join(`user:${socket.userId}`)
    }

    socket.on('map:join', (ack) => {
      socket.join('public-map')
      if (typeof ack === 'function') ack(currentMapRevision())
    })
    socket.on('map:leave', () => socket.leave('public-map'))

    // Issue rooms
    socket.on('issue:join', (issueId) => socket.join(`issue:${issueId}`))
    socket.on('issue:leave', (issueId) => socket.leave(`issue:${issueId}`))
  })

  return io
}

export function initSocket(httpServer, clientOrigins) {
  const io = new Server(httpServer, {
    cors: { origin: clientOrigins, credentials: true },
    allowRequest: (req, allow) => {
      const origin = req.headers.origin
      allow(null, !origin || clientOrigins.includes(origin))
    },
    transports: ['websocket', 'polling'],
  })

  return setupSocket(io)
}
