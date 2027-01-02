import { asyncHandler } from '../utils/asyncHandler.js'
import Notification from '../models/Notification.js'

function ownNotifications(user) {
  return {
    userId: user._id,
    ...(user.role === 'user' ? { type: { $nin: ['issue_created', 'issue_updated'] } } : {}),
  }
}

export const listMyNotifications = asyncHandler(async (req, res) => {
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ ...ownNotifications(req.user) })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Notification.countDocuments({ ...ownNotifications(req.user), read: false }),
  ])
  return res.json({ success: true, data: notifications, meta: { unreadCount } })
})

export const markNotificationRead = asyncHandler(async (req, res) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, ...ownNotifications(req.user) },
    { read: true, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    { returnDocument: 'after' },
  )
  return res.json({ success: true, data: notif })
})

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany(
    { ...ownNotifications(req.user), read: false },
    { read: true, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
  )
  return res.json({ success: true, message: 'All marked as read' })
})
