import { useState, useRef } from 'react'
import { Upload, X } from 'lucide-react'
import { Spinner } from '../ui/index'
import { TYPES, overBatchLimit, MAX_FILES as MAX, MAX_MB as MB } from './photos'
import { issuesApi } from '../../api/index'
import { getErr } from '../../utils/helpers'
import { toast } from 'react-toastify'

export function IssueImageManager({ issue, canEdit, onUpdate }) {
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const ref = useRef()

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files)
    if (!files.length) return
    if (
      overBatchLimit(files) ||
      files.length + issue.images.length > MAX ||
      files.some((file) => file.size > MB * 1024 * 1024 || !TYPES.includes(file.type))
    ) {
      toast.error(
        'Choose up to five JPEG, PNG or WebP photos per issue, 10 MiB each and 20 MiB combined.',
      )
      e.target.value = ''
      return
    }
    const fd = new FormData()
    files.forEach((f) => fd.append('images', f))
    setUploading(true)
    try {
      const res = await issuesApi.uploadImages(issue._id, fd)
      toast.success(`${res.data.data.length} image(s) uploaded`)
      onUpdate()
    } catch (err) {
      toast.error(getErr(err))
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  const handleDelete = async (fileId) => {
    setDeleting(fileId)
    try {
      await issuesApi.deleteImage(issue._id, fileId)
      toast.success('Photo removed')
      onUpdate()
    } catch (err) {
      toast.error(getErr(err))
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="space-y-3">
      {issue.images?.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {issue.images.map((img, index) => (
            <div
              key={img.id || img.url}
              className="relative group rounded-xl overflow-hidden aspect-video border border-slate-100"
            >
              <a href={img.url} target="_blank" rel="noopener noreferrer">
                <img
                  src={img.thumbnailUrl || img.url}
                  alt={`Photo ${index + 1} of ${issue.title}`}
                  loading="lazy"
                  decoding="async"
                  width="320"
                  height="220"
                  className="h-full w-full object-cover hover:scale-105 transition-transform duration-300"
                />
              </a>
              {canEdit && (
                <button
                  className="absolute top-1.5 right-1.5 h-6 w-6 bg-red-500 text-white rounded-full flex items-center justify-center  transition-opacity shadow"
                  onClick={() => handleDelete(img.id)}
                  aria-label={`Delete photo ${index + 1}`}
                  disabled={deleting === img.id}
                >
                  {deleting === img.id ? <Spinner size="sm" /> : <X className="h-3 w-3" />}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {canEdit && issue.images?.length < MAX && (
        <>
          <button
            type="button"
            className="btn-secondary btn btn-sm"
            onClick={() => ref.current?.click()}
            disabled={uploading}
          >
            {uploading ? <Spinner size="sm" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? 'Uploading…' : 'Add Photos'}
          </button>
          <input
            ref={ref}
            type="file"
            accept={TYPES.join(',')}
            multiple
            className="hidden"
            onChange={handleUpload}
          />
        </>
      )}
    </div>
  )
}
