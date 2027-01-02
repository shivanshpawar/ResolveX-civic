import { authorizedSubscriber } from '../socket/index.js'
import Notification from '../models/Notification.js'
import User from '../models/User.js'

function normalizeId(id) {
  return id?.toString?.() || String(id)
}

function toSocketPayload(notif) {
  return {
    _id: notif._id,
    type: notif.type,
    payload: notif.payload,
    read: notif.read ?? false,
    createdAt: notif.createdAt,
  }
}

async function emitNotification(io, notif, roles) {
  if (!io || !notif?.userId) return
  const uid = normalizeId(notif.userId)
  const sockets = await io.in('user:' + uid).fetchSockets()
  await Promise.all(
    sockets.map(async (socket) => {
      if (socket.data.uid === uid && (await authorizedSubscriber(socket, roles))) {
        socket.emit('notification:new', toSocketPayload(notif))
      }
    }),
  )
}

export async function createNotification({ userId, type, payload = {}, io }) {
  if (!userId) return null
  const notif = await Notification.create({ userId, type, payload }).catch((error) => {
    console.error('Notification delivery failed', type, error.name)
    return null
  })
  await emitNotification(io, notif)
  return notif
}

export async function createNotifications({ userIds = [], roles, type, payload = {}, io }) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(normalizeId))]
  if (!uniqueIds.length) return []

  const notifs = await Notification.insertMany(
    uniqueIds.map((userId) => ({ userId, type, payload })),
  )

  await Promise.all(notifs.map((notif) => emitNotification(io, notif, roles)))
  return notifs
}

async function notifyRoles({ roles = [], excludeUserIds = [], type, payload = {}, io }) {
  const uniqueRoles = [...new Set(roles.filter(Boolean))]
  if (!uniqueRoles.length) return []

  const excluded = [...new Set(excludeUserIds.filter(Boolean).map(normalizeId))]
  const query = {
    role: { $in: uniqueRoles },
    suspended: { $ne: true },
  }
  if (excluded.length) query._id = { $nin: excluded }

  const users = await User.find(query).select('_id').lean()
  return createNotifications({
    roles: uniqueRoles,
    userIds: users.map((user) => user._id),
    type,
    payload,
    io,
  })
}

// Delivery follows a successful write. A notification failure must not prompt a duplicate report.
export async function createRoleNotifications(options) {
  try {
    return await notifyRoles(options)
  } catch (error) {
    console.error('Role notification failed', options.type, error.name)
    return []
  }
}
