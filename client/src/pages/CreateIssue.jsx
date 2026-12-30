import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  MapPin,
  Pencil,
  Eye,
  Info,
} from 'lucide-react'
import { issuesApi } from '../api'
import { LocalPhoto } from '../components/issues/LocalPhoto'
import PhotoUploader from '../components/issues/PhotoUploader'
import ReportLocation from '../components/issues/ReportLocation'
import { formatCoordinates, hasCoordinates } from '../components/issues/coordinates'
import { ErrorAlert, Spinner, StatusBadge } from '../components/ui'
import { CATEGORIES, cn, getErr, notify } from '../utils/helpers'

const steps = [
  {
    title: 'Issue details',
    short: 'Details',
    icon: FileText,
    tip: 'Include a nearby street or landmark and describe how the problem affects people.',
  },
  {
    title: 'Location & photos',
    short: 'Location',
    icon: MapPin,
    tip: 'Pin the problem itself. A clear, well-lit photo helps moderators understand the issue.',
  },
  {
    title: 'Review & submit',
    short: 'Review',
    icon: CheckCircle2,
    tip: 'Check the details and pin before posting. You can edit your report on its page later.',
  },
]
const initial = {
  title: '',
  category: '',
  description: '',
  latitude: null,
  longitude: null,
  location: '',
  files: [],
}

function validate(form, step) {
  if (step === 0) {
    if (form.title.trim().length < 5) return ['title', 'Enter a title of at least 5 characters.']
    if (!form.category) return ['category', 'Choose the category that best fits the problem.']
    if (form.description.trim().length < 10)
      return ['description', 'Describe the issue in at least 10 characters.']
  }
  if (step === 1) {
    if (!hasCoordinates(form.latitude, form.longitude))
      return ['pin', 'Place a pin on the map or use your location.']
    if (form.location.trim().length < 2) return ['location', 'Enter an address or nearby landmark.']
  }
}

function Details({ form, update, error: [invalid, message] }) {
  const hint = (name) =>
    name === invalid && (
      <p className="mt-1 text-sm text-red-700" id="field-error" role="alert">
        {message}
      </p>
    )
  const field = (name) => ({
    id: name,
    value: form[name],
    onChange: (e) => update({ [name]: e.target.value }),
    'aria-invalid': invalid === name,
    'aria-describedby': invalid === name ? 'field-error' : undefined,
    'aria-required': true,
    className: 'input',
  })
  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="title" className="label flex justify-between">
          Title <span className="text-xs font-normal text-slate-500">{form.title.length}/140</span>
        </label>
        <input
          {...field('title')}
          maxLength={140}
          placeholder="Pothole near the library entrance"
        />
        {hint('title')}
      </div>
      <div>
        <label htmlFor="category" className="label">
          Category
        </label>
        <select {...field('category')}>
          <option value="">Choose a category</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {hint('category')}
      </div>
      <div>
        <label htmlFor="description" className="label flex justify-between">
          Description{' '}
          <span className="text-xs font-normal text-slate-500">{form.description.length}/2000</span>
        </label>
        <textarea
          {...field('description')}
          maxLength={2000}
          rows={5}
          placeholder="What happened? When did you notice it? Is it blocking access or creating a hazard?"
        />
        <p className="text-xs text-slate-600">
          At least 10 characters. Leave out phone numbers and personal details.
        </p>
        {hint('description')}
      </div>
    </div>
  )
}

function Review({ form, go, locked }) {
  return (
    <div className="space-y-5">
      {[0, 1].map((i) => (
        <div
          key={i}
          className="space-y-2 rounded-xl border border-slate-200 p-4 [overflow-wrap:anywhere]"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm text-slate-600">{steps[i].title}</h3>
            {!locked && (
              <button
                type="button"
                aria-label={'Edit ' + steps[i].title}
                className="btn btn-ghost btn-sm text-primary-800"
                onClick={() => go(i)}
              >
                <Pencil size={14} />
                Edit
              </button>
            )}
          </div>
          {i === 0 ? (
            <>
              <p className="font-display text-lg font-bold">{form.title}</p>
              <p className="text-sm font-semibold text-primary-800">{form.category}</p>
              <p className="whitespace-pre-line text-sm">{form.description}</p>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">{form.location}</p>
              <p className="font-mono text-xs text-slate-600">
                {formatCoordinates(form.latitude, form.longitude)}
              </p>
              <div className="flex flex-wrap gap-2">
                {form.files.length ? (
                  form.files.map((file, i) => (
                    <LocalPhoto key={i} file={file} className="h-16 w-16 rounded-lg object-cover" />
                  ))
                ) : (
                  <span className="text-sm text-slate-600">No photos attached</span>
                )}
              </div>
            </>
          )}
        </div>
      ))}
      <div className="flex items-center gap-2 text-sm">
        <StatusBadge status="new" />
        Moderators will be notified when you submit.
      </div>
    </div>
  )
}

export default function CreateIssue() {
  const navigate = useNavigate()
  const [form, setForm] = useState(initial)
  const [step, setStep] = useState(0)
  const [error, setError] = useState([])
  const [busy, setBusy] = useState('')
  const [saved, setSaved] = useState('')
  const title = useRef()
  const progress = useRef()
  const active = steps[step]
  const update = (change) => {
    setForm((prev) => ({ ...prev, ...change }))
    setError([])
  }
  function go(index) {
    if (busy || saved) return
    setError([])
    setStep(index)
    requestAnimationFrame(() => {
      title.current?.focus({ preventScroll: true })
      progress.current?.scrollIntoView({ block: 'start' })
    })
  }
  function advance() {
    const problem = validate(form, step)
    if (problem) {
      setError(problem)
      const field = document.getElementById(problem[0])
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'center' })
      return
    }
    go(step + 1)
  }
  async function submit() {
    if (busy) return
    setBusy('Saving report…')
    setError([])
    let id = saved
    try {
      const { files, ...details } = form
      if (!id) {
        const response = await issuesApi.create(details)
        id = response.data.data._id
        setSaved(id)
      }
      if (files.length) {
        setBusy('Uploading photos…')
        const fd = new FormData()
        for (const file of files) fd.append('images', file)
        await issuesApi.uploadImages(id, fd)
      }
      notify.success('Issue reported successfully!')
      navigate('/issues/' + id, { replace: true })
    } catch (e) {
      title.current?.scrollIntoView({ block: 'center' })
      setError([
        'submit',
        id
          ? 'Your report is saved, but photo upload could not be confirmed. Retry the photos or open the report.'
          : getErr(e),
      ])
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-5">
        <h1 className="page-title tracking-tight">Report a civic issue</h1>
        <p className="page-sub">Help your community find and track a local problem.</p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="card min-w-0 rounded-2xl">
          <ol
            ref={progress}
            aria-label="Report progress"
            className="flex scroll-mt-[calc(var(--header)+0.5rem)] rounded-t-2xl border-b bg-slate-50 px-2 py-3 sm:px-5"
          >
            {steps.map(({ short }, i) => (
              <li key={short} className="flex min-w-0 flex-1 items-center last:flex-none">
                <button
                  type="button"
                  onClick={() => go(i)}
                  disabled={i >= step || !!busy || !!saved}
                  aria-current={i === step ? 'step' : undefined}
                  className={cn(
                    'flex min-h-11 flex-col items-center gap-1 text-xs font-semibold sm:flex-row sm:gap-2 sm:text-sm',
                    i <= step ? 'text-primary-800' : 'text-slate-500',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-7 w-7 place-content-center rounded-full text-xs',
                      i <= step ? 'bg-primary-800 text-white' : 'border bg-white',
                    )}
                  >
                    {i < step ? <Check size={15} /> : i + 1}
                  </span>
                  {short}
                </button>
                {i < 2 && (
                  <span
                    className={cn(
                      'mx-2 h-0.5 flex-1 sm:mx-4',
                      i < step ? 'bg-primary-800' : 'bg-slate-200',
                    )}
                  />
                )}
              </li>
            ))}
          </ol>
          <div className="space-y-5 p-4 sm:p-6">
            {error[0] === 'submit' && <ErrorAlert message={error[1]} />}
            <h2
              ref={title}
              tabIndex={-1}
              className="flex scroll-mt-24 items-center gap-2 text-lg outline-none"
            >
              <active.icon size={20} className="text-primary-800" />
              {active.title}
            </h2>
            {step === 0 && <Details form={form} update={update} error={error} />}
            {step === 1 && (
              <>
                <div id="pin" tabIndex={-1} className="scroll-mt-24">
                  <ReportLocation value={form} onChange={update} error={error} />
                </div>
                <div className="space-y-2 border-t pt-4">
                  <h3 className="text-sm">
                    Photos{' '}
                    <span className="font-normal text-slate-600">
                      · Optional ({form.files.length}/5)
                    </span>
                  </h3>
                  <PhotoUploader files={form.files} onChange={(files) => update({ files })} />
                </div>
              </>
            )}
            {step === 2 && <Review form={form} go={go} locked={busy || saved} />}
            <p className="flex items-start gap-2 text-xs leading-relaxed text-slate-600">
              <Eye size={16} className="shrink-0" />
              Your name, report, exact pin and photos will be public. Avoid private information.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t p-4 sm:px-6">
            {saved ? (
              <Link to={'/issues/' + saved} className="btn btn-ghost">
                View report
              </Link>
            ) : step > 0 ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={!!busy}
                onClick={() => go(step - 1)}
              >
                <ArrowLeft size={16} />
                Back
              </button>
            ) : (
              <Link className="btn btn-ghost" to="/issues">
                Cancel
              </Link>
            )}
            <button
              type="button"
              className="btn btn-primary min-h-11"
              disabled={!!busy}
              onClick={step === 2 ? submit : advance}
            >
              {busy ? (
                <>
                  <Spinner size="sm" />
                  {busy}
                </>
              ) : saved ? (
                'Retry photos'
              ) : step === 2 ? (
                'Submit report'
              ) : (
                <>
                  {step === 0 ? 'Continue' : 'Review'}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
        <aside className="space-y-3 rounded-2xl border border-blue-100 bg-blue-50 p-5">
          <div className="flex items-center gap-2 text-primary-800">
            <Info size={17} />
            <h2 className="text-sm">Step {step + 1} of 3</h2>
          </div>
          <p className="text-sm leading-relaxed text-slate-700">{active.tip}</p>
        </aside>
      </div>
    </div>
  )
}
