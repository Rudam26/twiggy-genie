import React, { useEffect, useState } from 'react'
import { X, LogOut, LocateFixed, ShieldCheck, MapPin } from 'lucide-react'
import { MapPicker } from './MapPicker.jsx'
export const diets = {
  veg: 'Vegetarian',
  jain: 'Jain',
  eggetarian: 'Eggetarian',
  nonveg: 'Non-vegetarian',
}
const tags = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish']
export const cities = ['Bengaluru', 'Mumbai', 'Chennai', 'Delhi', 'Hyderabad', 'Pune']
export const initial = {
  city: 'Bengaluru',
  address: '',
  budget: 500,
  allergens: [],
  diet: 'veg',
}
export const display = (s) => s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())
export function Modal({ title, close, children }) {
  useEffect(() => {
    function escape(e) {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
export function Profile({ me, mode, close, save, logout, pending }) {
  const [showPassword, reveal] = useState(false)
  const [strength, setStrength] = useState('')
  const [tab, setTab] = useState(mode)
  const [draft, setDraft] = useState(me.profile)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mapMode, setMapMode] = useState(null)
  const back = () => setMapMode(null)
  function update(fields) {
    setDraft((d) => ({ ...d, ...fields }))
  }
  async function submit(e) {
    e.preventDefault()
    if (busy || pending) return
    if (tab !== 'login' && !draft.address.trim())
      return setError('Enter a delivery address or choose a map pin.')
    setError('')
    setBusy(true)
    const values = Object.fromEntries(new FormData(e.currentTarget))
    try {
      await save(tab, draft, values)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title={
        mapMode
          ? 'Choose delivery location'
          : tab === 'login'
            ? 'Welcome back'
            : tab === 'signup'
              ? 'Create an account'
              : 'Your preferences'
      }
      close={
        mapMode
          ? back
          : () => {
              if (!busy) close()
            }
      }
    >
      {mapMode && (
        <MapPicker
          draft={draft}
          useGPS={mapMode === 'gps'}
          onCancel={back}
          onConfirm={(location) => {
            update(location)
            setError('')
            back()
          }}
        />
      )}
      <form hidden={!!mapMode} onSubmit={submit}>
        {tab !== 'profile' && (
          <>
            <label>
              Email
              <input name="email" required type="email" autoComplete="email" />
            </label>
            <label>
              Password
              <input
                name="password"
                required
                type={showPassword ? 'text' : 'password'}
                onChange={(e) =>
                  setStrength(
                    e.target.value.length < 8
                      ? 'Use at least 8 characters'
                      : e.target.value.length < 12
                        ? 'Longer is stronger. Try 12 or more characters.'
                        : 'Good length. Use a unique passphrase.',
                  )
                }
                minLength={8}
                maxLength={128}
                placeholder="At least 8 characters"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
            <div className="row between password-help">
              <small>{tab === 'signup' && strength}</small>
              <button type="button" className="link" onClick={() => reveal(!showPassword)}>
                {showPassword ? 'Hide' : 'Show'} password
              </button>
            </div>
            <small>
              {tab === 'login'
                ? 'Signing in opens your saved cart and orders.'
                : 'Use a demo address and a unique password. Demo accounts may reset when the server restarts.'}
            </small>
          </>
        )}
        {tab !== 'login' && (
          <>
            {me.email && <p>{me.email}</p>}
            <label>
              Display name (optional)
              <input
                value={draft.displayName ?? ''}
                maxLength={40}
                placeholder="How should we greet you?"
                onChange={(e) => update({ displayName: e.target.value })}
              />
            </label>
            {!!draft.saved?.length && (
              <div className="row address-book">
                {draft.saved.map((a) => (
                  <span className="row" key={a.label}>
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        update({ city: a.city, address: a.address, lat: a.lat, lng: a.lng })
                      }
                    >
                      {a.label} · {a.city}
                    </button>
                    <button
                      type="button"
                      aria-label={'Forget ' + a.label}
                      onClick={() =>
                        update({ saved: draft.saved.filter((x) => x.label !== a.label) })
                      }
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="fields">
              <label>
                City
                <select
                  value={draft.city}
                  onChange={(e) =>
                    update({
                      city: e.target.value,
                      lat: undefined,
                      lng: undefined,
                      address: '',
                    })
                  }
                >
                  {cities.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label>
                Budget (₹)
                <input
                  value={draft.budget || ''}
                  type="number"
                  min="1"
                  max="100000"
                  required
                  onChange={(e) => update({ budget: Number(e.target.value) })}
                />
              </label>
            </div>
            <label>
              Delivery address
              <input
                value={draft.address}
                placeholder="Building, street and area"
                required
                maxLength="180"
                onChange={(e) => update({ address: e.target.value })}
              />
            </label>
            <div className="location-line">
              <button className="secondary" type="button" onClick={() => setMapMode('pin')}>
                <MapPin size={15} /> Pick on map
              </button>
              <button className="secondary" type="button" onClick={() => setMapMode('gps')}>
                <LocateFixed size={15} /> Use GPS
              </button>
            </div>
            {draft.lat != null ? (
              <div className="row between pin-status">
                <small>Using your map pin</small>
                <button
                  type="button"
                  className="link"
                  onClick={() => update({ lat: undefined, lng: undefined })}
                >
                  Remove pin
                </button>
              </div>
            ) : (
              <small>ETA from city centre</small>
            )}
            <div className="row address-book">
              {['Home', 'Work'].map((label) => (
                <button
                  key={label}
                  type="button"
                  disabled={!draft.address.trim()}
                  className="link"
                  onClick={() =>
                    update({
                      saved: [
                        ...(draft.saved ?? []).filter((x) => x.label !== label),
                        {
                          label,
                          city: draft.city,
                          address: draft.address,
                          lat: draft.lat,
                          lng: draft.lng,
                        },
                      ],
                    })
                  }
                >
                  {draft.saved?.some((a) => a.label === label) ? 'Update' : 'Save as'} {label}
                </button>
              ))}
            </div>
            <label>
              Diet
              <select value={draft.diet} onChange={(e) => update({ diet: e.target.value })}>
                {Object.entries(diets).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Allergies</legend>
              <div className="tags">
                {tags.map((tag) => (
                  <button
                    type="button"
                    key={tag}
                    aria-pressed={draft.allergens.includes(tag)}
                    onClick={() =>
                      update({
                        allergens: draft.allergens.includes(tag)
                          ? draft.allergens.filter((t) => t !== tag)
                          : [...draft.allergens, tag],
                      })
                    }
                  >
                    {display(tag)}
                  </button>
                ))}
              </div>
            </fieldset>
            <small className="row note">
              <ShieldCheck size={18} /> Filters use menu tags. Cross-contact information is
              unavailable.
            </small>
          </>
        )}
        {tab === 'profile' && (
          <details className="memory">
            <summary>Preference memory</summary>
            <small>
              Suggestions use recent orders in this city. Clearing memory keeps your receipts and
              saved favourites.
            </small>
            {(() => {
              const orders = me.orders.filter(
                (o) =>
                  o.created_at > (draft.rememberSince ?? 0) &&
                  o.status !== 'CANCELLED' &&
                  o.city === draft.city,
              )
              if (!orders.length) return <small>No remembered meals in this city.</small>
              const top = (fields) =>
                [...new Set(fields)].sort(
                  (a, b) =>
                    fields.filter((f) => f === b).length - fields.filter((f) => f === a).length,
                )[0]
              return (
                <>
                  <p>
                    {top(orders.map((o) => o.restaurant.name))} ·{' '}
                    {top(orders.map((o) => o.restaurant.cuisine))}
                  </p>
                  <small>
                    Average spend ₹
                    {Math.round(orders.reduce((s, o) => s + o.total, 0) / orders.length)} · Typical
                    spice {top(orders.flatMap((o) => o.items.map((d) => d.spice_level)))}/5 ·
                    Usually{' '}
                    {top(
                      orders.map((o) => {
                        const h = new Date(o.created_at + 330 * 60000).getUTCHours()
                        return h < 11
                          ? 'breakfast'
                          : h < 16
                            ? 'lunch'
                            : h < 18
                              ? 'snacks'
                              : 'dinner'
                      }),
                    )}
                  </small>
                  <button
                    type="button"
                    className="link"
                    onClick={() => update({ rememberSince: Date.now() })}
                  >
                    Clear preference memory
                  </button>
                </>
              )
            })()}
          </details>
        )}
        {error && <div role="alert">{error}</div>}
        <button className="primary" disabled={busy || pending}>
          {busy
            ? 'Please wait…'
            : tab === 'login'
              ? 'Sign in'
              : tab === 'signup'
                ? 'Create account'
                : 'Save preferences'}
        </button>
        {tab === 'profile' && me.email && (
          <button type="button" className="text-link" disabled={busy} onClick={logout}>
            <LogOut size={16} /> Sign out
          </button>
        )}
        {!me.email && (
          <button
            type="button"
            className="text-link"
            disabled={busy}
            onClick={() => {
              reveal(false)
              setTab(tab === 'login' ? 'signup' : 'login')
              setError('')
            }}
          >
            {tab === 'login' ? 'New here? Create an account' : 'Already registered? Sign in'}
          </button>
        )}
      </form>
    </Modal>
  )
}
