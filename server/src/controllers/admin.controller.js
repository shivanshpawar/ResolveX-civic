import { issueView, issueViews } from '../services/publicViews.js'
import { revokeEarlierSessions } from '../services/session.service.js'
import { publishIssue, reviewFields } from '../services/issue.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import Issue from '../models/Issue.js'
import User from '../models/User.js'
import { StatusCodes } from 'http-status-codes'
import ApiError from '../utils/ApiError.js'
import { createNotification } from '../services/notification.service.js'

const STATUS_LABELS = {
  new: 'New',
  in_review: 'In Review',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
}

const statusLabel = (status) => STATUS_LABELS[status] || status?.replace(/_/g, ' ') || 'updated'

function statusNotificationPayload(issue, status, actor, rejectionReason = '') {
  const cleanReason = status === 'rejected' ? rejectionReason : ''
  const reason = cleanReason ? ` Reason: ${cleanReason}` : ''
  return {
    issueId: issue._id,
    title: issue.title,
    category: issue.category,
    location: issue.location,
    status,
    statusLabel: statusLabel(status),
    rejectionReason: cleanReason,
    actorUserId: actor._id,
    actorName: actor.fullName,
    message: `Your issue "${issue.title}" was marked ${statusLabel(status)}.${reason}`,
  }
}

export const getAdminStats = asyncHandler(async (_req, res) => {
  const [totalIssues, pendingReview, resolvedToday, activeUsers] = await Promise.all([
    Issue.countDocuments(),
    Issue.countDocuments({ status: 'in_review' }),
    Issue.countDocuments({
      status: 'resolved',
      resolvedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    }),
    User.countDocuments({ suspended: false }),
  ])

  return res.json({
    success: true,
    data: { totalIssues, pendingReview, resolvedToday, activeUsers },
  })
})

async function adminPage(req, res, Model, fields, filter) {
  const { page, limit, search } = req.validated.query
  if (search) {
    const escaped = search.replace(/[.*+?^$()|{}[\]\\]/g, '\\$&')
    filter.$or = fields.map((field) => ({ [field]: { $regex: escaped, $options: 'i' } }))
  }
  const query = Model.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
  if (Model === User) query.select('-passwordHash')
  const [data, total] = await Promise.all([query.lean(), Model.countDocuments(filter)])
  res.json({
    success: true,
    data: Model === Issue ? await issueViews(data, req.user) : data,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  })
}

export const listAdminIssues = asyncHandler(async (req, res) => {
  const { status, category } = req.validated.query
  const filter = {}
  if (status) filter.status = status
  if (category) filter.category = category
  return adminPage(req, res, Issue, ['title', 'location'], filter)
})

export const moderateIssue = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const issue = await Issue.findById(req.params.id)
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')

  const { status, rejectionReason = '' } = req.validated.body
  const previousStatus = issue.status
  Object.assign(issue, reviewFields({ status, rejectionReason }, req.user._id, issue))
  await issue.save()

  if (
    status &&
    status !== previousStatus &&
    issue.reportedBy.toString() !== req.user._id.toString()
  ) {
    await createNotification({
      userId: issue.reportedBy,
      type: 'issue_status_changed',
      payload: statusNotificationPayload(issue, status, req.user, issue.rejectionReason),
      io,
    })
  }

  publishIssue(io, issue)

  return res.json({ success: true, data: await issueView(issue, req.user) })
})

export const bulkModerateIssues = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const { issueIds = [], status, rejectionReason = '' } = req.validated.body
  if (!Array.isArray(issueIds) || issueIds.length === 0) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'issueIds array is required')
  }
  if (!status) throw new ApiError(StatusCodes.BAD_REQUEST, 'status is required')

  const beforeIssues = await Issue.find({ _id: { $in: issueIds } })
  const previousStatusById = new Map(
    beforeIssues.map((issue) => [issue._id.toString(), issue.status]),
  )

  if (beforeIssues.length)
    await Issue.bulkWrite(
      beforeIssues.map((issue) => ({
        updateOne: {
          filter: { _id: issue._id },
          update: { $set: reviewFields({ status, rejectionReason }, req.user._id, issue) },
        },
      })),
    )

  const updatedIssues = await Issue.find({ _id: { $in: issueIds } })
  await Promise.all(
    updatedIssues.map(async (issue) => {
      const changed = previousStatusById.get(issue._id.toString()) !== status
      if (changed && issue.reportedBy.toString() !== req.user._id.toString()) {
        await createNotification({
          userId: issue.reportedBy,
          type: 'issue_status_changed',
          payload: statusNotificationPayload(issue, status, req.user, issue.rejectionReason),
          io,
        })
      }
      publishIssue(io, issue)
    }),
  )

  return res.json({
    success: true,
    message: 'Bulk moderation applied',
    data: { count: updatedIssues.length },
  })
})

export const listUsers = asyncHandler(async (req, res) => {
  return adminPage(req, res, User, ['fullName', 'email'], {})
})

export const updateUserRole = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  if (req.user._id.equals(req.params.id)) throw new ApiError(403, 'You cannot change your own role')
  const { role } = req.validated.body
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { role },
    { returnDocument: 'after' },
  ).select('-passwordHash')
  if (!user) throw new ApiError(StatusCodes.NOT_FOUND, 'User not found')

  if (user._id.toString() !== req.user._id.toString()) {
    await createNotification({
      userId: user._id,
      type: 'account_role_changed',
      payload: {
        role: user.role,
        actorUserId: req.user._id,
        actorName: req.user.fullName,
        message: `Your account role was changed to ${user.role}.`,
      },
      io,
    })
  }

  return res.json({ success: true, data: user })
})

export const setUserSuspended = asyncHandler(async (req, res) => {
  if (req.user._id.equals(req.params.id)) throw new ApiError(403, 'You cannot suspend yourself')
  const { suspended } = req.validated.body
  const user = await User.findByIdAndUpdate(
    req.params.id,
    { $set: { suspended }, ...(suspended ? { $inc: { sessionVersion: 1 } } : {}) },
    { returnDocument: 'after' },
  ).select('+sessionVersion')
  if (!user) throw new ApiError(404, 'User not found')
  if (user.suspended) await revokeEarlierSessions(req.app.get('io'), user, true)
  const safe = user.toObject()
  delete safe.passwordHash
  delete safe.sessionVersion
  return res.json({ success: true, data: safe })
})
