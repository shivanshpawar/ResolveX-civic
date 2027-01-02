import { issueViews } from '../services/publicViews.js'
import { checkPassword, hashPassword } from '../utils/passwords.js'
import { clearSessionCookies, replacePassword } from '../services/session.service.js'
import { StatusCodes } from 'http-status-codes'
import User from '../models/User.js'
import Issue from '../models/Issue.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { uploadIssueImage, deleteImageByFileId } from '../services/imagekit.service.js'

export const getMyProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('-passwordHash')
  return res.json({ success: true, data: user })
})

export const updateMyProfile = asyncHandler(async (req, res) => {
  const updates = req.validated.body
  const user = await User.findByIdAndUpdate(req.user._id, updates, {
    returnDocument: 'after',
    runValidators: true,
  }).select('-passwordHash')

  return res.json({ success: true, data: user })
})

export const changeMyPassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.validated.body
  if (!currentPassword || !newPassword) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'currentPassword and newPassword are required')
  }

  const user = await User.findById(req.user._id).select('+passwordHash')
  const valid = await checkPassword(currentPassword, user.passwordHash)
  if (!valid) throw new ApiError(StatusCodes.BAD_REQUEST, 'Current password is incorrect')

  await replacePassword(user, await hashPassword(newPassword), req.app.get('io'))
  clearSessionCookies(res)

  return res.json({ success: true, message: 'Password updated successfully' })
})

export const uploadMyAvatar = asyncHandler(async (req, res) => {
  const file = req.file
  if (!file) throw new ApiError(StatusCodes.BAD_REQUEST, 'Avatar file is required')

  const user = await User.findById(req.user._id).select('+avatarFileId')
  const previous = user.avatarFileId

  const uploaded = await uploadIssueImage({
    file,
    issueId: 'avatars',
  })

  try {
    // A second upload may have replaced this avatar while ImageKit was processing it.
    const result = await User.updateOne(
      { _id: user._id, avatarFileId: previous || { $in: [null, ''] } },
      { $set: { avatarUrl: uploaded.url, avatarFileId: uploaded.fileId } },
    )
    if (!result.matchedCount) throw new ApiError(409, 'Avatar changed. Reload your profile.')
  } catch (error) {
    await deleteImageByFileId(uploaded.fileId).catch(() =>
      console.error('Could not remove unsaved avatar'),
    )
    throw error
  }
  if (previous)
    await deleteImageByFileId(previous).catch(() =>
      console.error('Could not remove previous avatar'),
    )

  return res.json({ success: true, data: { avatarUrl: uploaded.url } })
})

export const getMyDashboard = asyncHandler(async (req, res) => {
  const userId = req.user._id
  const [totalIssues, resolvedIssues, inProgressIssues, recentIssues] = await Promise.all([
    Issue.countDocuments({ reportedBy: userId }),
    Issue.countDocuments({ reportedBy: userId, status: 'resolved' }),
    Issue.countDocuments({ reportedBy: userId, status: 'in_progress' }),
    Issue.find({ reportedBy: userId }).sort({ createdAt: -1 }).limit(5),
  ])

  return res.json({
    success: true,
    data: {
      totalIssues,
      resolvedIssues,
      inProgressIssues,
      recentIssues: await issueViews(recentIssues, req.user),
    },
  })
})
