import { StatusCodes } from 'http-status-codes'
import Comment from '../models/Comment.js'
import { publishIssue, reviewFields } from '../services/issue.service.js'
import mongoose from 'mongoose'
import Issue from '../models/Issue.js'
import Upvote from '../models/Upvote.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { uploadIssueImage, deleteImageByFileId } from '../services/imagekit.service.js'
import { createNotification, createRoleNotifications } from '../services/notification.service.js'

const STATUS_LABELS = {
  new: 'New',
  in_review: 'In Review',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  rejected: 'Rejected',
}

const statusLabel = (status) => STATUS_LABELS[status] || status?.replace(/_/g, ' ') || 'updated'

const issuePayload = (issue) => ({
  issueId: issue._id,
  title: issue.title,
  category: issue.category,
  location: issue.location,
})

function buildQuery(q) {
  const filter = {}
  if (q.category) filter.category = q.category
  if (q.status) filter.status = q.status
  if (q.userId && mongoose.isValidObjectId(q.userId)) filter.reportedBy = q.userId
  if (q.search) filter.$text = { $search: q.search }
  return filter
}

export const listIssues = asyncHandler(async (req, res) => {
  const { page = '1', limit = '20', sort = 'newest' } = req.validated.query
  const safePage = Math.max(1, Number(page))
  const safeLimit = Math.min(100, Math.max(1, Number(limit)))
  const filter = buildQuery(req.validated.query)

  const sortMap = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    most_upvoted: { upvotes: -1, createdAt: -1 },
  }

  const [issues, total] = await Promise.all([
    Issue.find(filter)
      .populate('reportedBy', 'fullName avatarUrl')
      .sort(sortMap[sort] || sortMap.newest)
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .lean(),
    Issue.countDocuments(filter),
  ])

  // Attach hasUpvoted per issue for authenticated users
  let upvotedIds = new Set()
  if (req.user && issues.length) {
    const issueIds = issues.map((i) => i._id)
    const upvotes = await Upvote.find({
      issueId: { $in: issueIds },
      userId: req.user._id,
    })
      .select('issueId')
      .lean()
    upvotedIds = new Set(upvotes.map((u) => u.issueId.toString()))
  }

  const enriched = issues.map((i) => ({
    ...i,
    hasUpvoted: upvotedIds.has(i._id.toString()),
  }))

  return res.json({
    success: true,
    data: enriched,
    meta: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) },
  })
})

export const getIssueById = asyncHandler(async (req, res) => {
  const issue = await Issue.findById(req.params.id)
    .populate('reportedBy', 'fullName avatarUrl')
    .lean()
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')

  let hasUpvoted = false
  if (req.user) {
    const upvote = await Upvote.findOne({ issueId: issue._id, userId: req.user._id })
    hasUpvoted = !!upvote
  }

  return res.json({ success: true, data: { ...issue, hasUpvoted } })
})

export const createIssue = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const { latitude, longitude, ...rest } = req.validated.body

  const issue = await Issue.create({
    ...rest,
    latitude,
    longitude,
    reportedBy: req.user._id,
    locationGeo:
      latitude != null && longitude != null
        ? { type: 'Point', coordinates: [longitude, latitude] }
        : undefined,
  })

  publishIssue(io, issue, 'created')

  await createRoleNotifications({
    roles: ['admin', 'moderator'],
    excludeUserIds: [req.user._id],
    type: 'issue_created',
    payload: {
      ...issuePayload(issue),
      actorUserId: req.user._id,
      actorName: req.user.fullName,
      message: `New ${issue.category} issue reported by ${req.user.fullName}: "${issue.title}"`,
    },
    io,
  })

  return res.status(StatusCodes.CREATED).json({ success: true, data: issue })
})

export const updateIssue = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const issue = await Issue.findById(req.params.id)
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')

  const isOwner = issue.reportedBy.toString() === req.user._id.toString()
  const isPrivileged = ['admin', 'moderator'].includes(req.user.role)
  if (!isOwner && !isPrivileged) throw new ApiError(StatusCodes.FORBIDDEN, 'Not allowed')

  const previousStatus = issue.status
  const updates = { ...req.validated.body }
  if (!isPrivileged && (updates.status !== undefined || updates.rejectionReason !== undefined)) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'Only moderators and administrators can review issues',
    )
  }
  if (updates.latitude != null && updates.longitude != null) {
    updates.locationGeo = { type: 'Point', coordinates: [updates.longitude, updates.latitude] }
  }
  if (updates.status) Object.assign(updates, reviewFields(updates, req.user._id, issue))
  Object.assign(issue, updates)
  await issue.save()

  // Notify reporter when status changes
  const statusChanged = updates.status && updates.status !== previousStatus
  if (statusChanged && issue.reportedBy.toString() !== req.user._id.toString()) {
    const rejectionReason = updates.status === 'rejected' ? issue.rejectionReason : ''
    const rejectedReason = rejectionReason ? ` Reason: ${rejectionReason}` : ''
    await createNotification({
      userId: issue.reportedBy,
      type: 'issue_status_changed',
      payload: {
        ...issuePayload(issue),
        status: updates.status,
        statusLabel: statusLabel(updates.status),
        rejectionReason,
        actorUserId: req.user._id,
        actorName: req.user.fullName,
        message: `Your issue "${issue.title}" was marked ${statusLabel(updates.status)}.${rejectedReason}`,
      },
      io,
    })
  }

  const reporterEdited =
    isOwner &&
    !statusChanged &&
    ['title', 'description', 'category', 'location', 'latitude', 'longitude'].some((field) =>
      Object.prototype.hasOwnProperty.call(updates, field),
    )
  if (reporterEdited) {
    await createRoleNotifications({
      roles: ['admin', 'moderator'],
      excludeUserIds: [req.user._id],
      type: 'issue_updated',
      payload: {
        ...issuePayload(issue),
        actorUserId: req.user._id,
        actorName: req.user.fullName,
        message: `${req.user.fullName} updated an issue: "${issue.title}"`,
      },
      io,
    })
  }

  publishIssue(io, issue)
  return res.json({ success: true, data: issue })
})

export const deleteIssue = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const issue = await Issue.findById(req.params.id)
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')
  const isOwner = issue.reportedBy.toString() === req.user._id.toString()
  if (!isOwner && req.user.role !== 'admin')
    throw new ApiError(StatusCodes.FORBIDDEN, 'Not allowed')

  if (!isOwner) {
    await createNotification({
      userId: issue.reportedBy,
      type: 'issue_deleted',
      payload: {
        deletedIssueId: issue._id,
        title: issue.title,
        actorUserId: req.user._id,
        actorName: req.user.fullName,
        message: `Your issue "${issue.title}" was deleted by ${req.user.fullName}.`,
      },
      io,
    })
  }

  await issue.deleteOne()
  publishIssue(io, issue, 'deleted')
  const cleanup = await Promise.allSettled([
    Comment.deleteMany({ issueId: issue._id }),
    Upvote.deleteMany({ issueId: issue._id }),
    ...issue.images.map((image) => deleteImageByFileId(image.fileId)),
  ])
  if (cleanup.some((result) => result.status === 'rejected'))
    console.error('Issue cleanup incomplete', issue.id)
  return res.json({ success: true, message: 'Issue deleted' })
})

export const uploadIssueImages = asyncHandler(async (req, res) => {
  const issue = await Issue.findById(req.params.id)
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')
  const isOwner = issue.reportedBy.toString() === req.user._id.toString()
  if (!isOwner && !['admin', 'moderator'].includes(req.user.role))
    throw new ApiError(StatusCodes.FORBIDDEN, 'Not allowed')
  const files = req.files || []
  if (!files.length) throw new ApiError(StatusCodes.BAD_REQUEST, 'No files provided')
  if (issue.images.length + files.length > 5) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'An issue can have at most five images')
  }
  const uploaded = []
  try {
    for (const file of files) {
      uploaded.push(await uploadIssueImage({ file, issueId: issue.id, userId: req.user.id }))
    }
    const result = await Issue.updateOne(
      {
        _id: issue._id,
        $expr: { $lte: [{ $size: '$images' }, 5 - uploaded.length] },
      },
      { $push: { images: { $each: uploaded } } },
    )
    if (!result.matchedCount) throw new ApiError(409, 'The photo limit changed. Reload the report.')
  } catch (error) {
    await Promise.allSettled(uploaded.map((img) => deleteImageByFileId(img.fileId)))
    throw error
  }
  return res.status(StatusCodes.CREATED).json({ success: true, data: uploaded })
})

export const deleteIssueImage = asyncHandler(async (req, res) => {
  const issue = await Issue.findById(req.params.id)
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')
  const isOwner = issue.reportedBy.toString() === req.user._id.toString()
  if (!isOwner && !['admin', 'moderator'].includes(req.user.role))
    throw new ApiError(StatusCodes.FORBIDDEN, 'Not allowed')
  const img = issue.images.find((i) => i.fileId === req.params.fileId)
  if (!img) throw new ApiError(StatusCodes.NOT_FOUND, 'Image not found')
  await deleteImageByFileId(req.params.fileId)
  issue.images = issue.images.filter((i) => i.fileId !== req.params.fileId)
  await issue.save()
  return res.json({ success: true, message: 'Image deleted' })
})

export const getNearbyIssues = asyncHandler(async (req, res) => {
  const lat = Number(req.query.lat),
    lng = Number(req.query.lng),
    km = Number(req.query.radiusKm || 5)
  if (
    !req.query.lat ||
    !req.query.lng ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    !Number.isFinite(km) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    km <= 0 ||
    km > 500
  )
    throw new ApiError(StatusCodes.BAD_REQUEST, 'lat and lng required')
  const issues = await Issue.find({
    locationGeo: {
      $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: km * 1000 },
    },
  })
    .populate('reportedBy', 'fullName')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean()
  return res.json({ success: true, data: issues })
})
