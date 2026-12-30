import { useState, useEffect, useRef } from 'react'
import { MapContainer, Marker, Popup, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { MapTiles } from './IssueMap'
import { STATUS_META } from '../../utils/helpers'

const position = (pin) => [pin.latitude, pin.longitude]

// Group data in screen pixels at the current zoom. No report text goes into Leaflet's icon HTML.
function groups(map, pins, zoom) {
  const cells = new Map()
  const viewport = map.getBounds().pad(0.3)
  for (const pin of pins) {
    const latlng = position(pin)
    if (!viewport.contains(latlng)) continue
    const point = map.project(latlng, zoom)
    const x = Math.floor(point.x / 50)
    const y = Math.floor(point.y / 50)
    let group
    for (let i = x - 1; i <= x + 1 && !group; i++) {
      for (let j = y - 1; j <= y + 1 && !group; j++) {
        const candidate = cells.get(i + ':' + j)
        if (
          candidate &&
          Math.abs(candidate.point.x - point.x) < 50 &&
          Math.abs(candidate.point.y - point.y) < 50
        )
          group = candidate
      }
    }
    if (!group) {
      group = { point, items: [] }
      cells.set(x + ':' + y, group)
    }
    group.items.push(pin)
  }
  return [...cells.values()].map(({ items }) => {
    const first = items[0]
    const cluster = items.length > 1
    const same =
      cluster &&
      items.every((pin) => pin.latitude === first.latitude && pin.longitude === first.longitude)
    const className = cluster
      ? 'map-cluster'
      : 'map-pin pin-' + (Object.hasOwn(STATUS_META, first.status) ? first.status : 'new')
    return {
      items,
      first,
      expand: cluster && zoom < map.getMaxZoom() && !same,
      center: position(first),
      icon: L.divIcon({
        className,
        iconSize: cluster ? [38, 38] : [24, 24],
        iconAnchor: cluster ? [19, 19] : [12, 23],
        html: cluster ? String(items.length) : '',
      }),
    }
  })
}

function Pins({ pins, camera, selected, onSelect }) {
  const [, refresh] = useState(0)
  const map = useMapEvents({
    moveend: () => refresh((n) => n + 1),
    resize: () => refresh((n) => n + 1),
  })
  const last = useRef(camera)
  const initialized = useRef(Boolean(pins.length || camera?.center))
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  useEffect(() => {
    if (initialized.current && last.current === camera) return
    if (!pins.length && !camera?.center) return
    last.current = camera
    initialized.current = true
    const target = pins.find((p) => p._id === camera?.issue) || (!camera && selected)
    if (camera?.center) map.setView(camera.center, 15)
    else if (target) map.setView(position(target), 17, { animate: false })
    else map.fitBounds(pins.map(position), { padding: [36, 36], maxZoom: 16, animate: false })
  }, [map, pins, camera, selected])
  const zoom = map.getZoom()
  const markers = groups(map, pins, zoom)
  return markers.map(({ items, first, center, icon, expand }) => {
    const cluster = items.length > 1
    const label = cluster
      ? items.length + ' reports'
      : first.title + ' · ' + STATUS_META[first.status]?.label
    return (
      <Marker
        key={first._id + '-' + items.length}
        position={center}
        icon={icon}
        alt={label}
        title={label}
        eventHandlers={{
          click: () => {
            if (expand)
              map.setView(L.latLngBounds(items.map(position)).getCenter(), Math.min(19, zoom + 2))
            else if (!cluster) onSelect(first._id)
          },
        }}
      >
        {cluster && !expand && (
          <Popup maxHeight={155} maxWidth={220}>
            <strong>Reports at this location</strong>
            {items.map((item) => (
              <button
                className="block w-full break-words py-2 text-left text-primary-800 underline"
                onClick={() => {
                  map.closePopup()
                  onSelect(item._id)
                }}
                key={item._id}
              >
                {item.title}
              </button>
            ))}
          </Popup>
        )}
      </Marker>
    )
  })
}

export default function ComplaintMap(props) {
  if (props.waiting)
    return (
      <p role="status" className="p-4">
        Loading reports…
      </p>
    )
  const { pins, selected, camera } = props
  const view = camera?.center
    ? { center: camera.center, zoom: 15 }
    : selected
      ? { center: position(selected), zoom: 17 }
      : pins.length
        ? { bounds: pins.map(position), boundsOptions: { padding: [36, 36], maxZoom: 16 } }
        : { center: [20.5937, 78.9629], zoom: 4 }
  return (
    <MapContainer {...view} minZoom={2} maxZoom={19} worldCopyJump className="h-full w-full">
      <MapTiles />
      <Pins {...props} />
    </MapContainer>
  )
}
