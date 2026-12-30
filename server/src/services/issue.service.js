import { randomUUID } from 'node:crypto'

// The HTTP snapshot and the Socket.IO room share a revision on the single API instance.
let revision = randomUUID()
export const currentMapRevision = () => revision

// Keep the public map projection identical for initial reads and live events.
export function mapPin(issue) {
  let { latitude, longitude } = issue
  if (latitude == null && longitude == null) {
    const [lng, lat] = issue.locationGeo?.coordinates || []
    if (lng === 0 && lat === 0) return null // old schema's unpinned default
    latitude = lat
    longitude = lng
  }
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    return null
  const { _id, title, category, status } = issue
  return { _id, title, category, status, latitude, longitude }
}

export function publishIssue(io, issue, action = 'updated') {
  revision = randomUUID()
  if (!io) return
  const issueId = String(issue._id)
  const room = io.to(`issue:${issueId}`)
  if (action === 'deleted') room.emit('issue:deleted', { issueId })
  else if (action === 'created') io.emit('issue:created', { issueId, issue })
  else room.emit('issue:updated', { issueId, issue })
  io.to('public-map').emit('map:change', {
    issueId,
    pin: action === 'deleted' ? null : mapPin(issue),
  })
}

export function reviewFields({ status, rejectionReason }, reviewer, issue) {
  const now = new Date()
  return {
    status,
    reviewedBy: reviewer,
    reviewedAt: now,
    rejectionReason: status === 'rejected' ? rejectionReason?.trim() || '' : '',
    resolvedAt: status === 'resolved' ? issue.resolvedAt || now : null,
  }
}
