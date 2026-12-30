import { hasCoordinates } from './coordinates'
import './map.css'
import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, useMapEvents, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png'
import iconUrl from 'leaflet/dist/images/marker-icon.png'
import shadowUrl from 'leaflet/dist/images/marker-shadow.png'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({ iconRetinaUrl, iconUrl, shadowUrl })

export function MapTiles() {
  const [failed, setFailed] = useState(false)
  return (
    <>
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        eventHandlers={{ tileerror: () => setFailed(true), tileload: () => setFailed(false) }}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />
      {failed && (
        <div
          role="status"
          className="absolute left-12 right-14 top-2 z-[1000] rounded bg-white p-2 text-center text-xs text-slate-700"
        >
          Map tiles unavailable. Try again later.
        </div>
      )}
    </>
  )
}
function MapSync({ latitude, longitude }) {
  const map = useMap()
  const prev = useRef(null)
  useEffect(() => {
    if (hasCoordinates(latitude, longitude)) {
      const lat = Number(latitude)
      const lng = Number(longitude)
      const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
      if (key !== prev.current) {
        map.setView([lat, lng], Math.max(map.getZoom(), 15), { animate: false })
        prev.current = key
      }
    }
  }, [latitude, longitude, map])
  return null
}

function ClickHandler({ onSelect }) {
  const map = useMapEvents({
    click: (e) => onSelect(e.latlng.lat, e.latlng.wrap().lng),
    keydown: (e) => {
      if (e.originalEvent.key === 'Enter' && e.originalEvent.target === map.getContainer()) {
        const point = map.getCenter().wrap()
        onSelect(point.lat, point.lng)
      }
    },
  })
  useEffect(() => {
    map
      .getContainer()
      .setAttribute(
        'aria-label',
        'Issue location. Pan with arrow keys and press Enter to pin the center.',
      )
  }, [map])
  return null
}

export function IssueMap({ latitude, longitude, title }) {
  if (!hasCoordinates(latitude, longitude)) return null
  const lat = Number(latitude)
  const lng = Number(longitude)
  return (
    <div
      className="h-52 sm:h-64 rounded-xl overflow-hidden border border-slate-200 "
      style={{ zIndex: 1 }}
    >
      <MapContainer
        zoomAnimation={false}
        center={[lat, lng]}
        zoom={15}
        className="h-full w-full"
        scrollWheelZoom={false}
      >
        <MapTiles />
        <Marker position={[lat, lng]}>
          <Popup>
            <span className="block max-w-48 break-words">{title}</span>
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  )
}

export function LocationPicker({ latitude, longitude, onSelect }) {
  const hasSelectedLocation = hasCoordinates(latitude, longitude)
  const lat = Number(latitude)
  const lng = Number(longitude)
  const center = hasSelectedLocation ? [lat, lng] : [20.5937, 78.9629]
  return (
    <div
      className="h-52 sm:h-64 rounded-xl overflow-hidden border border-slate-200 "
      style={{ zIndex: 1 }}
    >
      <MapContainer
        zoomAnimation={false}
        center={center}
        zoom={hasSelectedLocation ? 14 : 5}
        className="h-full w-full"
      >
        <MapTiles />
        <ClickHandler onSelect={onSelect} />
        {hasSelectedLocation && (
          <>
            <MapSync latitude={lat} longitude={lng} />
            <Marker position={[lat, lng]}>
              <Popup>Issue location</Popup>
            </Marker>
          </>
        )}
      </MapContainer>
    </div>
  )
}
