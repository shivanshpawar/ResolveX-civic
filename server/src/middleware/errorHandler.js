import { StatusCodes } from 'http-status-codes'
import env from '../config/env.js'
import multer from 'multer'

export function notFoundHandler(req, res) {
  return res.status(StatusCodes.NOT_FOUND).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  })
}

export function errorHandler(err, _req, res, _next) {
  if (res.headersSent) return _next(err)
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE'
    return res.status(tooLarge ? 413 : 400).json({
      success: false,
      message: tooLarge
        ? 'Each image must be 10 MB or smaller'
        : 'Invalid upload or too many files',
    })
  }
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    return res.status(400).json({ success: false, message: 'Invalid identifier' })
  }
  if (err.code === 11000)
    return res.status(409).json({ success: false, message: 'This entry already exists.' })
  const statusCode = err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR
  const isProductionServerError =
    env.nodeEnv === 'production' && statusCode >= StatusCodes.INTERNAL_SERVER_ERROR

  return res.status(statusCode).json({
    success: false,
    message: isProductionServerError
      ? 'Internal server error'
      : err.message || 'Internal server error',
    details: isProductionServerError ? null : err.details || null,
  })
}
