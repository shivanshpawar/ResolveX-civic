import { listPins, reverseGeocode } from '../controllers/map.controller.js'
import { Router } from 'express'
import {
  createIssue,
  deleteIssue,
  deleteIssueImage,
  getIssueById,
  getNearbyIssues,
  listIssues,
  updateIssue,
  uploadIssueImages,
} from '../controllers/issues.controller.js'
import { setUpvote } from '../controllers/upvotes.controller.js'
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js'
import { validate } from '../middleware/validate.js'
import { authorizeIssueUpload, uploadQuota, receivePhotos } from '../middleware/upload.js'
import {
  createIssueSchema,
  mapQuerySchema,
  coordinatesSchema,
  listIssuesSchema,
  updateIssueSchema,
} from '../validators/issue.validator.js'

const router = Router()

router.get('/', optionalAuth, validate(listIssuesSchema), listIssues)
router.get('/nearby/search', optionalAuth, getNearbyIssues)
router.get('/map', validate(mapQuerySchema), listPins)
router.post('/reverse-geocode', requireAuth, validate(coordinatesSchema), reverseGeocode)
router.get('/:id', optionalAuth, getIssueById)
router.post('/', requireAuth, requireRole('user'), validate(createIssueSchema), createIssue)
router.patch('/:id', requireAuth, validate(updateIssueSchema), updateIssue)
router.delete('/:id', requireAuth, deleteIssue)
// Existing POST clients can still add a vote.
router.post('/:id/upvote', requireAuth, setUpvote)
router.put('/:id/upvote', requireAuth, setUpvote)
router.delete('/:id/upvote', requireAuth, setUpvote)
router.post(
  '/:id/images',
  requireAuth,
  authorizeIssueUpload,
  uploadQuota,
  receivePhotos('images', 5, uploadIssueImages),
)
router.delete('/:id/images/:fileId', requireAuth, deleteIssueImage)

export default router
