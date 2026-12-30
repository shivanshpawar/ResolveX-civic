export function hasCoordinates(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}
export function issueCoordinates({ latitude, longitude, locationGeo }) {
  if (hasCoordinates(latitude, longitude)) return { latitude, longitude }
  const [lng, lat] = locationGeo?.coordinates || []
  return latitude == null &&
    longitude == null &&
    hasCoordinates(lat, lng) &&
    (lat !== 0 || lng !== 0)
    ? { latitude: lat, longitude: lng }
    : null
}
export const formatCoordinates = (latitude, longitude) =>
  `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
