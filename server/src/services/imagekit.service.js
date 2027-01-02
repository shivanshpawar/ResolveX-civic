import { randomUUID } from 'node:crypto'
import imageKit from '../config/imagekit.js'

export async function uploadIssueImage({ file, issueId }) {
  const folder = `/resolvex/issues/${issueId}`
  const fileName = randomUUID() + '.' + file.format

  const uploaded = await imageKit.upload({
    file: file.buffer,
    fileName,
    folder,
    useUniqueFileName: true,
    tags: ['resolvex', 'issue-image'],
  })

  try {
    if (!uploaded?.fileId || !uploaded.url)
      throw new Error('Image provider returned an incomplete upload')
    return {
      url: uploaded.url,
      fileId: uploaded.fileId,
      thumbnailUrl: imageKit.url({
        src: uploaded.url,
        transformation: [{ width: 320, height: 220, crop: 'at_max' }],
      }),
      name: uploaded.name,
      size: uploaded.size || 0,
    }
  } catch (error) {
    if (uploaded?.fileId)
      await deleteImageByFileId(uploaded.fileId).catch(() =>
        console.error('Could not remove unpublished image'),
      )
    throw error
  }
}

export async function deleteImageByFileId(fileId) {
  return imageKit.deleteFile(fileId)
}
