import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, MapPin } from 'lucide-react'

export const CITY_CENTERS = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
}

const pinIcon = L.divIcon({
  className: 'twiggy-pin',
  html: '<svg viewBox="0 0 28 36" width="32" height="40" aria-hidden="true"><path d="M14 0C6.3 0 0 6.2 0 13.8 0 23.6 14 36 14 36s14-12.4 14-22.2C28 6.2 21.7 0 14 0z" fill="#e84f1d"/><circle cx="14" cy="13.5" r="5.5" fill="#fff"/></svg>',
  iconSize: [32, 40],
  iconAnchor: [16, 40],
})

function formatNominatim(data) {
  const a = data?.address || {}
  const parts = [
    a.house_number && a.road ? `${a.house_number} ${a.road}` : a.road || a.amenity || a.building,
    a.neighbourhood || a.suburb || a.residential || a.village || a.quarter,
    a.city || a.town || a.county,
    a.state,
    a.postcode,
  ]
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i)
  const short = parts.join(', ').trim()
  if (short) return short.slice(0, 180)
  return typeof data?.display_name === 'string' ? data.display_name.trim().slice(0, 180) : ''
}

export async function reverseGeocode(lat, lng) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(4500),
    })
    if (res.ok) {
      const text = formatNominatim(await res.json())
      if (text) return text
    }
  } catch {
    // Try secondary provider below.
  }
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) })
    if (res.ok) {
      const d = await res.json()
      const text = [d.locality, d.city, d.principalSubdivision, d.postcode]
        .filter(Boolean)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .join(', ')
        .trim()
        .slice(0, 180)
      if (text) return text
    }
  } catch {
    // Try server fallback below.
  }
  try {
    const token = sessionStorage.twiggy
    const res = await fetch(
      `/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        signal: AbortSignal.timeout(4500),
      },
    )
    if (res.ok) {
      const { address } = await res.json()
      if (address) return address
    }
  } catch {
    // Fall through to coordinates.
  }
  return `GPS location (${lat.toFixed(4)}, ${lng.toFixed(4)})`
}

export function MapPicker({ city, initialLat, initialLng, onConfirm, onCancel }) {
  const start =
    initialLat != null && initialLng != null
      ? [initialLat, initialLng]
      : CITY_CENTERS[city] || CITY_CENTERS.Bengaluru
  const container = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const seq = useRef(0)
  const [coords, setCoords] = useState({ lat: start[0], lng: start[1] })
  const [address, setAddress] = useState('')
  const [loading, setLoading] = useState(true)
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')

  async function resolve(lat, lng) {
    const id = ++seq.current
    setCoords({ lat, lng })
    setLoading(true)
    const label = await reverseGeocode(lat, lng)
    if (seq.current === id) {
      setAddress(label)
      setLoading(false)
    }
  }

  useEffect(() => {
    const map = L.map(container.current, { zoomControl: true }).setView(start, 16)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map)
    const marker = L.marker(start, { draggable: true, icon: pinIcon }).addTo(map)
    marker.on('dragend', () => {
      const pos = marker.getLatLng()
      resolve(pos.lat, pos.lng)
    })
    map.on('click', (e) => {
      marker.setLatLng(e.latlng)
      resolve(e.latlng.lat, e.latlng.lng)
    })
    mapRef.current = map
    markerRef.current = marker
    resolve(start[0], start[1])
    const timer = setTimeout(() => map.invalidateSize(), 60)
    return () => {
      clearTimeout(timer)
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [])

  function locateMe() {
    if (!navigator.geolocation) return setError('Location is unavailable in this browser.')
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        const latlng = [c.latitude, c.longitude]
        mapRef.current?.setView(latlng, 16)
        markerRef.current?.setLatLng(latlng)
        resolve(c.latitude, c.longitude)
        setLocating(false)
      },
      () => {
        setLocating(false)
        setError('Could not get your GPS location. Tap anywhere on the map instead.')
      },
    )
  }

  return (
    <div className="map-picker">
      <p className="map-hint">Tap anywhere or drag the pin to set your delivery spot.</p>
      <div className="map-wrap">
        <div ref={container} className="map-canvas" aria-label="Delivery location map" />
        <button
          type="button"
          className="map-gps"
          onClick={locateMe}
          disabled={locating}
          aria-label="Locate me"
        >
          <LocateFixed size={15} /> {locating ? 'Locating…' : 'My GPS'}
        </button>
      </div>
      <div className="map-address">
        <MapPin size={16} />
        <span>{loading ? 'Finding address…' : address}</span>
      </div>
      {error && <div role="alert">{error}</div>}
      <div className="map-actions">
        <button type="button" className="map-cancel" onClick={onCancel}>
          Back
        </button>
        <button
          type="button"
          className="primary"
          disabled={loading}
          onClick={() => onConfirm({ ...coords, address })}
        >
          Use this location
        </button>
      </div>
    </div>
  )
}
