export const TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp']
export const MAX_FILES = 5
export const MAX_MB = 10
export const MAX_BATCH_MB = 20
export const overBatchLimit = (files) =>
  files.reduce((bytes, file) => bytes + file.size, 0) > MAX_BATCH_MB * 1024 * 1024
