import { rankByVotes } from '../services/publicViews.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import Issue from '../models/Issue.js'

export const getAnalyticsSummary = asyncHandler(async (_req, res) => {
  const counts = await Issue.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
  const totals = Object.fromEntries(counts.map(({ _id, count }) => [_id, count]))
  const inProgressIssues = totals.in_progress || 0

  return res.json({
    success: true,
    data: {
      totalIssues: counts.reduce((total, row) => total + row.count, 0),
      openIssues: (totals.new || 0) + (totals.in_review || 0) + inProgressIssues,
      inProgressIssues,
      resolvedIssues: totals.resolved || 0,
    },
  })
})

export const getIssueTrends = asyncHandler(async (req, res) => {
  const days = Math.min(366, Math.max(1, Math.floor(Number(req.query.days)) || 30))
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

  const trends = await Issue.aggregate([
    { $match: { createdAt: { $gte: since } } },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' },
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } },
  ])

  return res.json({ success: true, data: trends })
})

export const getCategoryBreakdown = asyncHandler(async (_req, res) => {
  const breakdown = await Issue.aggregate([
    { $group: { _id: '$category', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ])

  return res.json({ success: true, data: breakdown })
})

export const getStatusDistribution = asyncHandler(async (_req, res) => {
  const data = await Issue.aggregate([
    { $group: { _id: '$status', count: { $sum: 1 } } },
    { $sort: { count: -1 } },
  ])
  return res.json({ success: true, data })
})

export const getTopIssues = asyncHandler(async (req, res) => {
  const limit = Math.min(50, Math.max(1, Math.floor(Number(req.query.limit)) || 10))
  const issues = await Issue.aggregate([
    ...rankByVotes,
    { $sort: { upvotes: -1, commentsCount: -1, createdAt: -1 } },
    { $limit: limit },
    { $project: { title: 1, status: 1, category: 1, upvotes: 1, commentsCount: 1, createdAt: 1 } },
  ])
  return res.json({ success: true, data: issues })
})

export const getResolutionMetrics = asyncHandler(async (_req, res) => {
  const data = await Issue.aggregate([
    { $match: { status: 'resolved', resolvedAt: { $ne: null } } },
    {
      $project: {
        category: 1,
        resolutionHours: {
          $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 1000 * 60 * 60],
        },
      },
    },
    {
      $group: {
        _id: '$category',
        avgResolutionHours: { $avg: '$resolutionHours' },
        resolvedCount: { $sum: 1 },
      },
    },
    { $sort: { avgResolutionHours: 1 } },
  ])
  return res.json({ success: true, data })
})
