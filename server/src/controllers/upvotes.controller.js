import { asyncHandler } from '../utils/asyncHandler.js'
import Issue from '../models/Issue.js'
import Upvote from '../models/Upvote.js'
import ApiError from '../utils/ApiError.js'
import { StatusCodes } from 'http-status-codes'
import { createNotification } from '../services/notification.service.js'

export const setUpvote = asyncHandler(async (req, res) => {
  const io = req.app.get('io')
  const issue = await Issue.findById(req.params.id).select('reportedBy title')
  if (!issue) throw new ApiError(StatusCodes.NOT_FOUND, 'Issue not found')
  const filter = { issueId: issue._id, userId: req.user._id }
  const upvoted = req.method !== 'DELETE'
  let changed
  if (upvoted) {
    try {
      const createdAt = new Date()
      const result = await Upvote.updateOne(
        filter,
        { $setOnInsert: { ...filter, createdAt, updatedAt: createdAt } },
        { upsert: true, timestamps: false },
      )
      changed = Boolean(result.upsertedCount)
    } catch (error) {
      if (error.code !== 11000 || !(await Upvote.exists(filter))) throw error
      changed = false
    }
  } else {
    changed = Boolean((await Upvote.deleteOne(filter)).deletedCount)
  }
  if (changed && upvoted && !(await Issue.exists({ _id: issue._id }))) {
    await Upvote.deleteOne(filter)
    throw new ApiError(404, 'Issue not found')
  }
  const count = await Upvote.countDocuments({ issueId: issue._id })
  if (changed)
    io?.to('issue:' + issue._id).emit('upvote:changed', { issueId: issue._id, upvotes: count })
  if (changed && upvoted && !issue.reportedBy.equals(req.user._id)) {
    await createNotification({
      userId: issue.reportedBy,
      type: 'issue_upvote',
      io,
      payload: {
        issueId: issue._id,
        actorUserId: req.user._id,
        actorName: req.user.fullName,
        upvotes: count,
        message: req.user.fullName + ' upvoted your issue "' + issue.title + '"',
      },
    })
  }
  return res.json({ success: true, data: { upvoted, upvotes: count } })
})
