import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { LocateFixed } from 'lucide-react'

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

export async function reverseGeocode(lat, lng, signal) {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`
    const res = await fetch(url, {
      headers: { 'Accept-Language': 'en' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(2300)]),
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
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(2300)]) })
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
    if (!token || signal.aborted) return ''
    const res = await fetch(
      `/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`,
      {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
        signal: AbortSignal.any([signal, AbortSignal.timeout(2300)]),
      },
    )
    if (res.ok) {
      const { address } = await res.json()
      if (address) return address
    }
  } catch {
    // Allow manual entry if no provider has an address.
  }
  return ''
}

export function MapPicker({ draft, useGPS, onConfirm, onCancel }) {
  const container = useRef(null)
  const locate = useRef(null)
  const [point, setPoint] = useState(null)
  const [address, setAddress] = useState('')
  const [locating, setLocating] = useState(useGPS)
  const [loading, setLoading] = useState(false)
  const [hint, setHint] = useState('')
  const [tileError, setTileError] = useState(false)
  const distance = point && Math.round(L.latLng(point).distanceTo(CITY_CENTERS[draft.city]) / 1000)

  useEffect(() => {
    const start = draft.lat != null ? [draft.lat, draft.lng] : CITY_CENTERS[draft.city]
    const map = L.map(container.current).setView(start, 16)
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
    })
    tiles
      .on('tileerror', () => setTileError(true))
      .on('tileload', () => setTileError(false))
      .addTo(map)
    const marker = L.marker(start, { draggable: true, icon: pinIcon }).addTo(map)
    let pending
    let timer
    function stop() {
      clearTimeout(timer)
      pending?.abort()
    }
    function select({ lat, lng }, label = '') {
      stop()
      marker.setLatLng([lat, lng])
      setPoint({ lat, lng })
      setLocating(false)
      setHint('')
      setAddress(label)
      setLoading(!label)
      if (label) return
      pending = new AbortController()
      const { signal } = pending
      timer = setTimeout(async () => {
        const value = await reverseGeocode(lat, lng, signal)
        if (signal.aborted) return
        setAddress(value)
        setLoading(false)
        if (!value) setHint('Enter the address for this pin below.')
      }, 400)
    }
    marker.on('dragend', () => select(marker.getLatLng()))
    map.on('click', (e) => select(e.latlng))
    locate.current = () => {
      stop()
      setLocating(true)
      setLoading(false)
      setPoint(null)
      setAddress('')
      setHint('')
      pending = new AbortController()
      const { signal } = pending
      function failed() {
        if (signal.aborted) return
        stop()
        setLocating(false)
        setHint(
          'GPS unavailable. Tap the map to choose your delivery point or go back and type an address.',
        )
      }
      if (!navigator.geolocation) return failed()
      timer = setTimeout(failed, 10000)
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (signal.aborted) return
          const pin = L.latLng(coords.latitude, coords.longitude)
          map.setView(pin, 16)
          select(pin)
        },
        failed,
        { timeout: 9000, enableHighAccuracy: true },
      )
    }
    if (useGPS) locate.current()
    else select(marker.getLatLng(), draft.lat != null ? draft.address : '')
    return () => {
      stop()
      map.remove()
    }
  }, [])

  return (
    <div className="map-picker">
      <p className="map-hint">Tap the map or drag the pin to your door in {draft.city}.</p>
      <div className="map-wrap">
        <div ref={container} className="map-canvas" aria-label="Delivery location map" />
        <button
          type="button"
          className="map-gps"
          onClick={() => locate.current()}
          disabled={locating}
          aria-label="Locate me"
        >
          <LocateFixed size={15} /> {locating ? 'Locating…' : 'My GPS'}
        </button>
      </div>
      {tileError && (
        <small role="status">
          Map tiles couldn’t load. Try GPS or go back to enter your address.
        </small>
      )}
      <div aria-live="polite">
        {hint && <small>{hint}</small>}
        {distance > 30 && (
          <small role="status">
            This pin is {distance} km from central {draft.city}. Check the city before saving. The
            demo covers six cities.
          </small>
        )}
        {point && (
          <label>
            Address at pin
            <textarea
              rows={3}
              value={address}
              disabled={loading}
              maxLength={180}
              placeholder={loading ? 'Finding address…' : 'Building, street and area'}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="map-actions">
        <button type="button" className="map-cancel" onClick={onCancel}>
          Back
        </button>
        <button
          type="button"
          className="primary"
          disabled={!point || loading || !address.trim()}
          onClick={() => onConfirm({ ...point, address: address.trim() })}
        >
          Use this location
        </button>
      </div>
    </div>
  )
}
