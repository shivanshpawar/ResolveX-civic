import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { LocateFixed, Maximize2, MapPinned, RefreshCw, X } from 'lucide-react'
import { useMapPins } from '../hooks/useMapPins'
import { STATUS_META, CATEGORIES } from '../utils/helpers'
import { StatusBadge } from '../components/ui'

const ComplaintMap = lazy(() => import('../components/issues/ComplaintMap'))
export default function MapPage() {
  const [mounted, mount] = useState(false)
  useEffect(() => mount(true), [])
  const { pins, state, live, retry } = useMapPins()
  const [params, setParams] = useSearchParams()
  const category = params.get('category') || ''
  const status = params.get('status') || ''
  const id = params.get('issue')
  // The router can commit a filter change after the click handler. Fit only when
  // those URL filters reach the same render as the new set of pins.
  const filterView = useMemo(() => ({ category, status }), [category, status])
  const [camera, setCamera] = useState(null)
  const [notice, setNotice] = useState('')
  const [locating, setLocating] = useState(false)
  const [limit, setLimit] = useState(30)
  const all = useMemo(() => Array.from(pins.values()).reverse(), [pins])
  const categories = useMemo(
    () => Array.from(new Set([...CATEGORIES, ...all.map((p) => p.category)])),
    [all],
  )
  const filtered = useMemo(
    () =>
      all.filter(
        (pin) => (!category || pin.category === category) && (!status || pin.status === status),
      ),
    [all, category, status],
  )
  const selected = filtered.find((pin) => pin._id === id)
  function update(changes) {
    const next = new URLSearchParams(params)
    for (const [key, val] of Object.entries(changes)) {
      if (val) next.set(key, val)
      else next.delete(key)
    }
    setParams(next, { replace: true })
  }
  function select(issue) {
    update({ issue })
    if (issue) {
      document.getElementById('complaint-map')?.scrollIntoView({ block: 'nearest' })
      setCamera({ issue })
    }
  }
  function filter(key, value) {
    update({ [key]: value, issue: null })
    setCamera(null)
    setLimit(30)
  }
  function locate() {
    if (!navigator.geolocation) {
      setNotice('Location is unavailable in this browser.')
      return
    }
    setLocating(true)
    setNotice('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false)
        setCamera({ center: [coords.latitude, coords.longitude] })
      },
      () => {
        setLocating(false)
        setNotice('Could not get your location. You can still pan and zoom.')
      },
      { timeout: 10000 },
    )
  }
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4 p-3 sm:p-5 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="page-title flex items-center gap-2">
            <MapPinned className="text-primary-800" />
            Complaint map
          </h1>
          <p className="page-sub">Explore public reports and follow their progress.</p>
        </div>
        <div className="flex items-center gap-2 text-sm" role="status">
          <span
            className={
              live ? 'h-2 w-2 rounded-full bg-emerald-600' : 'h-2 w-2 rounded-full bg-amber-500'
            }
          />
          {state === 'loading'
            ? 'Loading reports…'
            : state === 'error'
              ? 'Refresh failed'
              : live
                ? 'Live updates'
                : 'Live updates paused'}
          <button aria-label="Refresh reports" onClick={retry} className="btn btn-ghost btn-icon">
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input min-w-0 flex-1 sm:max-w-64"
          aria-label="Filter map by category"
          value={category}
          onChange={(e) => filter('category', e.target.value)}
        >
          <option value="">All categories</option>
          {categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          className="input min-w-0 flex-1 sm:max-w-48"
          aria-label="Filter map by status"
          value={status}
          onChange={(e) => filter('status', e.target.value)}
        >
          <option value="">All statuses</option>
          {Object.entries(STATUS_META).map(([key, v]) => (
            <option key={key} value={key}>
              {v.label}
            </option>
          ))}
        </select>
        <button
          className="btn btn-secondary hidden sm:inline-flex"
          onClick={locate}
          disabled={locating}
        >
          <LocateFixed size={17} />
          {locating ? 'Locating…' : 'Near me'}
        </button>
      </div>
      {state === 'error' && (
        <p role="alert">
          Could not update reports.{' '}
          <button className="underline" onClick={retry}>
            Retry
          </button>
        </p>
      )}
      {notice && (
        <p role="alert" className="text-sm text-amber-900">
          {notice}
        </p>
      )}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-3">
          <div
            id="complaint-map"
            className="card relative isolate h-[clamp(320px,calc(var(--screen)-16rem),860px)] scroll-mt-20 overflow-hidden bg-slate-100"
          >
            {mounted && (
              <Suspense
                fallback={
                  <p className="p-4" role="status">
                    Loading map…
                  </p>
                }
              >
                <ComplaintMap
                  waiting={state === 'loading' && !pins.size}
                  pins={filtered}
                  camera={camera ?? filterView}
                  selected={selected}
                  onSelect={select}
                />
              </Suspense>
            )}
            <div className="absolute right-3 top-3 z-[1001] flex flex-col gap-2">
              <button
                onClick={() => setCamera({ fit: true })}
                aria-label="Fit all reports"
                title="Fit all reports"
                className="btn btn-icon bg-white shadow-md"
              >
                <Maximize2 size={19} />
              </button>
              <button
                className="btn btn-icon bg-white shadow-md sm:hidden"
                aria-label="Near me"
                disabled={locating}
                onClick={locate}
              >
                <LocateFixed size={19} />
              </button>
            </div>
            {selected && (
              <div className="card absolute bottom-7 left-3 right-3 z-[1001] flex items-start justify-between gap-2 p-3 shadow-lg sm:max-w-sm">
                <div className="min-w-0">
                  <StatusBadge status={selected.status} />
                  <p className="mt-1 text-xs text-slate-600">{selected.category}</p>
                  <Link
                    to={'/issues/' + selected._id}
                    className="line-clamp-2 break-words font-semibold text-primary-800 underline"
                  >
                    {selected.title}
                  </Link>
                </div>
                <button
                  onClick={() => select(null)}
                  aria-label="Close preview"
                  className="btn btn-ghost btn-icon"
                >
                  <X size={16} />
                </button>
              </div>
            )}
          </div>
          <div
            className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-xs text-slate-700"
            aria-label="Map legend"
          >
            {Object.entries(STATUS_META).map(([key, value]) => (
              <span className="flex items-center gap-1.5" key={key}>
                <span className={'map-legend h-2.5 w-2.5 rounded-full pin-' + key} />
                {value.label}
              </span>
            ))}
          </div>
        </div>
        <section className="card flex min-w-0 flex-col overflow-hidden xl:max-h-[clamp(360px,calc(var(--screen)-13rem),900px)]">
          <h2 className="border-b px-4 py-3 text-base">
            Reports{' '}
            {state === 'ready' && <span className="text-slate-600">({filtered.length})</span>}
          </h2>
          {state === 'ready' && !filtered.length && (
            <div className="p-5 text-sm">
              No matching pins.{' '}
              {(category || status) && (
                <button
                  className="underline"
                  onClick={() => {
                    setParams({})
                    setCamera(null)
                    setLimit(30)
                  }}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
          <div className="divide-y overflow-auto">
            {filtered.slice(0, limit).map((pin) => (
              <button
                key={pin._id}
                onClick={() => select(pin._id)}
                className={
                  'block w-full px-4 py-3 text-left hover:bg-blue-50 ' +
                  (pin === selected ? 'bg-blue-50' : '')
                }
              >
                <span className="block break-words text-sm font-semibold">{pin.title}</span>
                <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <StatusBadge status={pin.status} />
                  {pin.category}
                </span>
              </button>
            ))}
            {filtered.length > limit && (
              <button className="btn btn-ghost w-full" onClick={() => setLimit((n) => n + 30)}>
                Show more reports
              </button>
            )}
          </div>
          <Link
            className="border-t p-3 text-center text-sm font-semibold text-primary-800"
            to="/issues"
          >
            Browse the full feed
          </Link>
        </section>
      </div>
    </div>
  )
}
