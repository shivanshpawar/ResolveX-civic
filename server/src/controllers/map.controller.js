import Issue from '../models/Issue.js'
import { currentMapRevision, mapPin } from '../services/issue.service.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { reverseLocation } from '../services/geocoder.js'

export const listPins = asyncHandler(async (req, res) => {
  const { cursor, limit } = req.validated.query
  const revision = currentMapRevision()
  const issues = await Issue.find(cursor ? { _id: { $gt: cursor } } : {})
    .sort({ _id: 1 })
    .select('title status category latitude longitude locationGeo')
    .limit(limit + 1)
    .lean()
  // Advance by the last scanned document even when a legacy page contains no valid pins.
  const nextCursor = issues.length > limit ? String(issues[limit - 1]._id) : null
  res.json({
    success: true,
    data: issues.slice(0, limit).map(mapPin).filter(Boolean),
    meta: { nextCursor, revision },
  })
})

export const reverseGeocode = asyncHandler(async (req, res) => {
  const { latitude, longitude } = req.validated.body
  const location = await reverseLocation(latitude, longitude)
  res.json({ success: true, data: { location } })
})
