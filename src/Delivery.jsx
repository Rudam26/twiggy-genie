import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { Modal } from './Profile.jsx'
import { CITY_CENTERS } from './MapPicker.jsx'
export function Delivery({ order, close }) {
  const container = useRef(null)
  const rider = useRef(null)
  const [now, setNow] = useState(Date.now())
  const start = [order.restaurant.lat, order.restaurant.lng]
  const end = order.destination ?? CITY_CENTERS[order.city]
  const elapsed = Math.max(0, (now - order.created_at) / 1000)
  const delivered = order.status === 'DELIVERED'
  const cancelled = order.status === 'CANCELLED'
  const progress = delivered
    ? 1
    : order.status === 'OUT_FOR_DELIVERY'
      ? Math.min(1, Math.max(0, (elapsed - 45) / 15))
      : 0
  useEffect(() => {
    const map = L.map(container.current, { scrollWheelZoom: false }).fitBounds([start, end], {
      padding: [38, 38],
      maxZoom: 16,
    })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map)
    L.polyline([start, end], { color: '#eb4918', dashArray: '6 8' }).addTo(map)
    for (const [pos, label] of [
      [start, 'Kitchen'],
      [end, 'Delivery'],
    ]) {
      L.circleMarker(pos, { color: '#36261d', radius: 6, fillOpacity: 1 })
        .bindTooltip(label, { permanent: true, direction: 'top' })
        .addTo(map)
    }
    rider.current = L.circleMarker(start, {
      radius: 9,
      color: 'white',
      weight: 3,
      fillColor: '#ed4818',
      fillOpacity: 1,
    }).addTo(map)
    return () => map.remove()
  }, [order.order_id])
  useEffect(() => {
    if (cancelled || delivered) return
    const tick = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(tick)
  }, [cancelled, delivered])
  useEffect(() => {
    rider.current?.setLatLng(start.map((v, i) => v + (end[i] - v) * progress))
  }, [progress])
  return (
    <Modal
      title={cancelled ? 'Order cancelled' : delivered ? 'Delivered' : 'Track delivery'}
      close={close}
    >
      <div className="map-canvas delivery" ref={container} aria-label="Simulated delivery route" />
      <h3>{order.restaurant.name}</h3>
      <p>
        {order.address}, {order.city}
      </p>
      <strong>
        {cancelled
          ? 'Cancelled'
          : delivered
            ? 'Your demo delivery is complete.'
            : order.status.replaceAll('_', ' ') +
              ' · ' +
              Math.max(0, Math.ceil(60 - elapsed)) +
              's remaining'}
      </strong>
      <p>
        {order.items.map((d) => d.quantity + ' × ' + d.name).join(', ')} · ₹{order.total}
      </p>
      <small>
        60-second simulation · Straight-line route to the saved pin or city centre. Menu ETA{' '}
        {order.eta_minutes} min.
      </small>
    </Modal>
  )
}
