import Upvote from '../models/Upvote.js'
import { mapPin } from './issue.service.js'

function author(person) {
  return person?.fullName ? { fullName: person.fullName, avatarUrl: person.avatarUrl || '' } : null
}
function owns(person, viewer) {
  return Boolean(viewer && (person?._id || person)?.toString() === viewer.id)
}
export const publicPhoto = ({ url, thumbnailUrl }) => ({ url, thumbnailUrl })
export function commentView(comment, viewer) {
  const { _id, issueId, parentId, text, isEdited, isDeleted, createdAt, updatedAt } = comment
  return {
    _id,
    issueId,
    parentId,
    text: isDeleted ? '[deleted]' : text,
    isEdited,
    isDeleted,
    createdAt,
    updatedAt,
    userId: isDeleted ? null : author(comment.userId),
    isOwner: owns(comment.userId, viewer),
  }
}

// The unique (issueId, userId) records are the only vote state. Compute both fields
// in one query for the displayed page, including records created before this release.
export async function issueViews(issues, viewer) {
  if (!issues.length) return []
  const totals = await Upvote.aggregate([
    { $match: { issueId: { $in: issues.map((i) => i._id) } } },
    {
      $group: {
        _id: '$issueId',
        upvotes: { $sum: 1 },
        hasUpvoted: { $max: { $eq: ['$userId', viewer?._id ?? null] } },
      },
    },
  ])
  const votes = new Map(totals.map((v) => [String(v._id), v]))
  return issues.map((issue) => {
    const {
      _id,
      title,
      description,
      category,
      status,
      location,
      reportedBy,
      commentsCount,
      createdAt,
      updatedAt,
      resolvedAt,
    } = issue
    const isOwner = owns(reportedBy, viewer)
    const canManage = isOwner || ['admin', 'moderator'].includes(viewer?.role)
    const pin = mapPin(issue)
    const vote = votes.get(String(_id))
    return {
      _id,
      title,
      description,
      category,
      status,
      location,
      latitude: pin?.latitude ?? null,
      longitude: pin?.longitude ?? null,
      commentsCount,
      createdAt,
      updatedAt,
      resolvedAt: resolvedAt ?? null,
      reportedBy: author(reportedBy),
      isOwner,
      images: (issue.images ?? []).map((image) => ({
        ...publicPhoto(image),
        ...(canManage ? { id: image._id } : {}),
      })),
      ...(canManage && status === 'rejected' ? { rejectionReason: issue.rejectionReason } : {}),
      hasUpvoted: vote?.hasUpvoted ?? false,
      upvotes: vote?.upvotes ?? 0,
    }
  })
}

export async function issueView(issue, viewer) {
  await issue.populate('reportedBy', 'fullName avatarUrl')
  return (await issueViews([issue], viewer))[0]
}

// Ranked queries must count before sorting and pagination. The lookup produces at most one row.
export const rankByVotes = [
  {
    $lookup: {
      from: Upvote.collection.name,
      localField: '_id',
      foreignField: 'issueId',
      pipeline: [{ $count: 'total' }],
      as: 'votes',
    },
  },
  { $set: { upvotes: { $ifNull: [{ $first: '$votes.total' }, 0] } } },
  { $unset: 'votes' },
]
