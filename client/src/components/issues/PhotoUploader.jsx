import { useState, useEffect, useCallback, useRef } from 'react'
import { Camera, Upload, X, ImageIcon, AlertCircle, Loader2, RotateCcw, ZoomIn } from 'lucide-react'
import { notify, cn } from '../../utils/helpers'
import { LocalPhoto } from './LocalPhoto'
import { TYPES, MAX_FILES, MAX_MB, MAX_BATCH_MB, overBatchLimit } from './photos'

function CameraModal({ onCapture, onClose }) {
  const videoRef = useRef()
  const canvasRef = useRef()
  const streamRef = useRef()
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [facing, setFacing] = useState('environment') // 'environment' | 'user'
  const [capturing, setCapturing] = useState(false)

  const startCamera = useCallback(async (facingMode, signal) => {
    // Stop any existing stream first
    streamRef.current?.getTracks().forEach((t) => t.stop())
    setReady(false)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      })
      if (signal.aborted) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.onloadedmetadata = () => {
          videoRef.current.play()
          setReady(true)
        }
      }
    } catch {
      if (!signal.aborted)
        setError('Camera access denied. Please allow camera permissions and try again.')
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    startCamera(facing, controller.signal)
    return () => {
      controller.abort()
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [facing, startCamera])

  const toggleFacing = () => {
    const next = facing === 'environment' ? 'user' : 'environment'
    setFacing(next)
  }

  const stop = () => streamRef.current?.getTracks().forEach((t) => t.stop())

  const capture = async () => {
    const v = videoRef.current,
      c = canvasRef.current
    if (!v || !c || !ready) return
    setCapturing(true)
    c.width = v.videoWidth
    c.height = v.videoHeight
    c.getContext('2d').drawImage(v, 0, 0)
    c.toBlob(
      (blob) => {
        if (!blob) {
          setCapturing(false)
          return
        }
        const file = new File([blob], `capture-${Date.now()}.jpg`, { type: 'image/jpeg' })
        stop()
        setCapturing(false)
        onCapture(file)
      },
      'image/jpeg',
      0.92,
    )
  }

  const close = () => {
    stop()
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-label="Camera"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex flex-col bg-black"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-black/80 z-10">
        <span className="text-white font-semibold text-sm flex items-center gap-2">
          <Camera className="h-4 w-4" /> Capture Photo
        </span>
        <button
          aria-label="Close camera"
          onClick={close}
          className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {error ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <AlertCircle className="h-12 w-12 text-red-400 mb-4" />
          <p className="text-white/70 text-sm mb-4">{error}</p>
          <button onClick={close} className="btn btn-sm bg-white/10 text-white hover:bg-white/20">
            Close
          </button>
        </div>
      ) : (
        <>
          {/* Video feed */}
          <div className="relative flex-1 bg-black overflow-hidden">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />
            {!ready && (
              <div className="absolute inset-0 flex items-center justify-center bg-black">
                <Loader2 className="h-10 w-10 text-white/50 animate-spin" />
              </div>
            )}
            {/* Viewfinder */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="w-3/4 max-w-xs aspect-square relative">
                <span className="absolute top-0 left-0 w-8 h-8 border-t-2 border-l-2 border-white/70 rounded-tl-lg" />
                <span className="absolute top-0 right-0 w-8 h-8 border-t-2 border-r-2 border-white/70 rounded-tr-lg" />
                <span className="absolute bottom-0 left-0 w-8 h-8 border-b-2 border-l-2 border-white/70 rounded-bl-lg" />
                <span className="absolute bottom-0 right-0 w-8 h-8 border-b-2 border-r-2 border-white/70 rounded-br-lg" />
              </div>
            </div>
          </div>
          <canvas ref={canvasRef} className="hidden" />

          {/* Controls */}
          <div className="flex items-center justify-between px-8 py-6 bg-black">
            <button
              onClick={close}
              className="text-white/60 hover:text-white text-sm font-medium w-14 text-left"
            >
              Cancel
            </button>
            {/* Shutter */}
            <button
              aria-label="Take photo"
              onClick={capture}
              disabled={!ready || capturing}
              className="h-16 w-16 rounded-full bg-white border-4 border-white/30 flex items-center justify-center shadow-xl active:scale-95 transition-transform disabled:opacity-50"
            >
              {capturing ? (
                <Loader2 className="h-6 w-6 text-slate-700 animate-spin" />
              ) : (
                <div className="h-12 w-12 rounded-full bg-white border-4 border-slate-300" />
              )}
            </button>
            {/* Flip camera */}
            <button
              aria-label="Switch camera"
              onClick={toggleFacing}
              className="text-white/60 hover:text-white p-2 rounded-full hover:bg-white/10 transition-colors w-14 flex justify-end"
            >
              <RotateCcw className="h-6 w-6" />
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/* ── Photo Uploader with drag-drop + camera ─────────────────── */
export default function PhotoUploader({ files, onChange }) {
  const [dragging, setDragging] = useState(false)
  const [showCamera, setShowCamera] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const inputRef = useRef()
  useEffect(() => {
    if (!showCamera && !lightbox) return
    const close = (e) => {
      if (e.key === 'Escape') {
        setShowCamera(false)
        setLightbox(null)
      }
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [showCamera, lightbox])

  const addFiles = useCallback(
    (incoming) => {
      const valid = Array.from(incoming).filter((f) => {
        if (!TYPES.includes(f.type)) {
          notify.error(`${f.name}: unsupported format`)
          return false
        }
        if (f.size > MAX_MB * 1024 * 1024) {
          notify.error(`${f.name}: exceeds ${MAX_MB}MB`)
          return false
        }
        return true
      })
      if (files.length + valid.length > MAX_FILES) notify.warn('You can attach up to five photos.')
      const batch = [...files, ...valid].slice(0, MAX_FILES)
      if (overBatchLimit(batch)) return notify.error('Choose up to 20 MiB of photos per upload.')
      onChange(batch)
    },
    [files, onChange],
  )

  const onDrop = (e) => {
    e.preventDefault()
    setDragging(false)
    addFiles(e.dataTransfer.files)
  }

  const handleCapture = (file) => {
    setShowCamera(false)
    addFiles([file])
  }

  const hasCamera = typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

  return (
    <>
      <div className="space-y-3">
        {/* Drop zone */}
        <div
          role="button"
          tabIndex={0}
          aria-label="Choose issue photos"
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              inputRef.current?.click()
            }
          }}
          className={cn(
            'border-2 border-dashed rounded-2xl p-6 text-center transition-all duration-200 cursor-pointer',
            dragging
              ? 'border-primary-800 bg-primary-50 scale-[1.01]'
              : 'border-slate-200 hover:border-primary-800/50 hover:bg-primary-50/20 ',
          )}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <div
            className={cn(
              'mx-auto mb-3 h-12 w-12 rounded-xl flex items-center justify-center',
              dragging ? 'bg-primary-100 ' : 'bg-slate-100 ',
            )}
          >
            <Upload className={cn('h-6 w-6', dragging ? 'text-primary-800' : 'text-slate-600')} />
          </div>
          <p className="text-sm font-semibold text-slate-700 ">
            {dragging ? 'Drop photos here...' : 'Choose photos or drop them here'}
          </p>
          <p className="text-xs text-slate-600 mt-1">
            JPEG, PNG, WebP · {MAX_MB} MiB each · {MAX_BATCH_MB} MiB total · up to {MAX_FILES}{' '}
            photos
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={TYPES.join(',')}
            multiple
            className="hidden"
            onChange={(e) => {
              addFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </div>

        {/* Camera button */}
        {hasCamera && (
          <button
            type="button"
            disabled={files.length >= MAX_FILES}
            onClick={() => setShowCamera(true)}
            className="w-full flex items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-slate-200 py-3 text-sm font-medium text-slate-600 hover:border-primary-800/50 hover:text-primary-800 hover:bg-primary-50/20 transition-all"
          >
            <Camera className="h-4 w-4" /> Take a photo
          </button>
        )}

        {/* Preview grid */}
        {files.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            {files.map((f, i) => (
              <div
                key={i}
                className="relative group rounded-xl overflow-hidden aspect-square border-2 border-slate-100 "
              >
                <LocalPhoto file={f} />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-start justify-between p-1">
                  <button
                    type="button"
                    aria-label={`Enlarge photo ${i + 1}`}
                    className="h-8 w-8 bg-black/60 text-white rounded-full flex items-center justify-center"
                    onClick={(e) => {
                      e.stopPropagation()
                      setLightbox(f)
                    }}
                  >
                    <ZoomIn className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove photo ${i + 1}`}
                    className="h-8 w-8 bg-red-600 text-white rounded-full flex items-center justify-center"
                    onClick={(e) => {
                      e.stopPropagation()
                      onChange(files.filter((_, j) => j !== i))
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                {i === 0 && (
                  <div className="absolute bottom-1 left-1 bg-primary-800 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">
                    COVER
                  </div>
                )}
              </div>
            ))}
            {files.length < MAX_FILES && (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="aspect-square rounded-xl border-2 border-dashed border-slate-200 hover:border-primary-800/40 flex flex-col items-center justify-center gap-1 text-slate-600 hover:text-primary-800 transition-colors"
              >
                <ImageIcon className="h-5 w-5" />
                <span className="text-[9px] font-bold">ADD</span>
              </button>
            )}
          </div>
        )}
      </div>

      {showCamera && <CameraModal onCapture={handleCapture} onClose={() => setShowCamera(false)} />}

      {/* Lightbox */}
      {lightbox && (
        <div
          role="dialog"
          aria-label="Photo preview"
          aria-modal="true"
          className="fixed inset-0 z-[9998] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <LocalPhoto file={lightbox} className="max-h-full max-w-full rounded-xl object-contain" />
          <button
            aria-label="Close photo"
            className="absolute top-4 right-4 text-white/70 hover:text-white p-2 rounded-full hover:bg-white/10"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      )}
    </>
  )
}
