import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { LocateFixed, MapPin, Loader2 } from 'lucide-react'
import { issuesApi } from '../../api'
import { formatCoordinates, hasCoordinates } from './coordinates'

const Picker = lazy(() => import('./IssueMap').then((m) => ({ default: m.LocationPicker })))

export default function ReportLocation({ value, onChange, error: [invalid, errorMessage] }) {
  const { latitude, longitude, location } = value
  const pinned = hasCoordinates(latitude, longitude)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState('')
  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])

  function cancel() {
    pending.current?.abort()
    setBusy('')
    setMessage('')
  }
  async function place(lat, lng) {
    cancel()
    if (!hasCoordinates(lat, lng)) {
      setMessage('Select a point inside the map.')
      return
    }
    const fallback = formatCoordinates(lat, lng)
    onChange({ latitude: lat, longitude: lng, location: fallback })
    pending.current = new AbortController()
    const { signal } = pending.current
    setBusy('address')
    try {
      const { data } = await issuesApi.reverse(lat, lng, signal)
      if (signal.aborted) return
      if (data.data.location) onChange({ location: data.data.location })
      else setMessage('Pin saved. Add a street or landmark to help reviewers find it.')
    } catch {
      if (!signal.aborted) setMessage('Address lookup unavailable. Your pin is saved.')
    } finally {
      if (!signal.aborted) setBusy('')
    }
  }
  function locate() {
    cancel()
    if (!navigator.geolocation) {
      setMessage('Location unavailable. Tap the map to drop a pin.')
      return
    }
    setBusy('gps')
    pending.current = new AbortController()
    const { signal } = pending.current
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!signal.aborted) place(coords.latitude, coords.longitude)
      },
      () => {
        if (!signal.aborted) {
          setBusy('')
          setMessage('Location unavailable. Allow location access or place a pin on the map.')
        }
      },
      { timeout: 12000, enableHighAccuracy: true },
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm text-slate-900">Issue location</h3>
          <p className="text-sm text-slate-600">Tap the map to place or move the pin.</p>
        </div>
        <button
          className="btn btn-secondary btn-sm min-h-11"
          type="button"
          onClick={locate}
          disabled={busy === 'gps'}
        >
          {busy === 'gps' ? (
            <Loader2 size={16} className="animate-spin" />
          ) : (
            <LocateFixed size={16} />
          )}
          Use my location
        </button>
      </div>
      {invalid === 'pin' && (
        <p className="text-sm text-red-700" role="alert">
          {errorMessage}
        </p>
      )}
      <Suspense
        fallback={
          <div className="skeleton h-64" role="status">
            Loading map…
          </div>
        }
      >
        <Picker latitude={latitude} longitude={longitude} onSelect={place} />
      </Suspense>
      <div role="status" className="text-sm text-slate-600">
        {pinned && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-1 text-emerald-900">
            <MapPin size={15} />
            <span className="font-mono text-xs">{formatCoordinates(latitude, longitude)}</span>
            <button
              type="button"
              className="ml-auto py-2 font-semibold underline"
              onClick={() => {
                cancel()
                onChange({ latitude: null, longitude: null, location: '' })
              }}
            >
              Remove pin
            </button>
          </div>
        )}
        {busy === 'address' ? 'Looking up the address…' : message}
      </div>
      <div>
        <label htmlFor="location" className="label">
          Address or landmark
        </label>
        <input
          id="location"
          aria-required="true"
          aria-invalid={invalid === 'location'}
          aria-describedby={invalid === 'location' ? 'location-error' : undefined}
          value={location}
          onFocus={(event) => {
            if (pinned && location === formatCoordinates(latitude, longitude)) event.target.select()
          }}
          maxLength={200}
          className="input"
          placeholder="Street, ward or nearby landmark"
          onChange={(e) => {
            cancel()
            onChange({ location: e.target.value })
          }}
        />
        {invalid === 'location' && (
          <p className="mt-1 text-sm text-red-700" id="location-error" role="alert">
            {errorMessage}
          </p>
        )}
        <p className="mt-1.5 text-xs text-slate-600">
          You can correct the address without moving the public pin.
        </p>
      </div>
    </div>
  )
}
