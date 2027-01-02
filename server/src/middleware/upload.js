import multer from 'multer'
import rateLimit from 'express-rate-limit'
import sharp from 'sharp'
import { promisify } from 'node:util'
import Issue from '../models/Issue.js'
import ApiError from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'

const MiB = 1024 * 1024
const maxFile = 10 * MiB
const maxBatch = 20 * MiB
const formats = new Map([
  ['image/jpeg', 'jpeg'],
  ['image/jpg', 'jpeg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
])
sharp.cache(false)
sharp.concurrency(1)
let receiving = 0

export const uploadQuota = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user.id,
  message: { success: false, message: 'Upload limit reached. Try again later.' },
})

export const authorizeIssueUpload = asyncHandler(async (req, _res, next) => {
  const issue = await Issue.findById(req.params.id).select('reportedBy images')
  if (!issue) throw new ApiError(404, 'Issue not found')
  if (!issue.reportedBy.equals(req.user._id) && !['admin', 'moderator'].includes(req.user.role))
    throw new ApiError(403, 'Not allowed')
  if (issue.images.length >= 5) throw new ApiError(400, 'An issue can have at most five images')
  req.uploadIssue = issue
  next()
})

// Count actual file bytes, including chunked requests. Stop retaining data at the cap.
const storage = {
  _handleFile(req, file, done) {
    const chunks = []
    let size = 0
    file.stream.on('data', (chunk) => {
      size += chunk.length
      req.imageBytes += chunk.length
      if (req.imageBytes <= maxBatch && size <= maxFile) chunks.push(chunk)
    })
    file.stream.once('end', () => {
      if (size > maxFile || req.imageBytes > maxBatch)
        return done(new ApiError(413, 'Limit photos to 10 MiB each and 20 MiB combined'))
      done(null, { buffer: Buffer.concat(chunks, size), size })
    })
  },
  _removeFile(_req, file, done) {
    delete file.buffer
    done()
  },
}

async function normalizePhoto(file) {
  const format = formats.get(file.mimetype)
  const bytes = file.buffer
  const signature =
    format === 'jpeg'
      ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      : format === 'png'
        ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
        : format === 'webp' &&
          bytes.subarray(0, 4).toString() === 'RIFF' &&
          bytes.subarray(8, 12).toString() === 'WEBP'
  if (!signature) throw new ApiError(400, 'The photo does not match its file type')
  try {
    const image = sharp(bytes, { limitInputPixels: 25000000, failOn: 'warning' })
    const info = await image.metadata()
    if (info.format !== format || info.pages > 1) throw new Error('Unsupported image')
    // Decode and encode before publication. Strip EXIF (including GPS) and trailing bytes.
    file.buffer = await image
      .rotate()
      .resize({ width: 4096, height: 4096, fit: 'inside', withoutEnlargement: true })
      .toFormat(format)
      .toBuffer()
    file.size = file.buffer.length
    file.format = format
  } catch {
    throw new ApiError(400, 'Choose a valid, still JPEG, PNG or WebP photo up to 25 megapixels')
  }
}

export function receivePhotos(field, limit, handler) {
  const upload = multer({
    storage,
    limits: { fileSize: maxFile + 1, files: limit, fields: 0, parts: limit + 1, fieldSize: 0 },
  })
  const parse = promisify(limit === 1 ? upload.single(field) : upload.array(field, limit))
  return asyncHandler(async (req, res, next) => {
    if (!req.is('multipart/form-data')) throw new ApiError(400, 'Multipart upload required')
    const cap = limit === 1 ? maxFile : maxBatch
    if (Number(req.headers['content-length']) > cap + 65536)
      throw new ApiError(413, 'Upload too large')
    if (receiving >= 2) throw new ApiError(503, 'Uploads are busy. Try again shortly.')
    receiving++
    req.imageBytes = 0
    try {
      try {
        await parse(req, res)
      } catch (error) {
        if (error instanceof multer.MulterError || error instanceof ApiError) throw error
        throw new ApiError(400, 'Invalid multipart upload')
      }
      const files = req.file ? [req.file] : req.files || []
      if ((req.uploadIssue?.images.length || 0) + files.length > 5)
        throw new ApiError(400, 'An issue can have at most five images')
      let total = 0
      for (const file of files) {
        await normalizePhoto(file)
        total += file.size
        if (file.size > maxFile || total > cap)
          throw new ApiError(413, 'Processed images exceed the upload limit')
      }
      if (!req.aborted) await handler(req, res, next)
    } finally {
      receiving--
    }
  })
}
