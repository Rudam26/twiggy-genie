import React, { useState } from 'react'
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
  address: 'City centre',
  budget: 500,
  allergens: [],
  diet: 'veg',
}
export const display = (s) => s.replace('_', ' ').replace(/^./, (c) => c.toUpperCase())
export function Modal({ title, close, children }) {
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
export function Profile({ me, mode, close, save, logout }) {
  const [tab, setTab] = useState(mode)
  const [draft, setDraft] = useState(me.profile)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [locating, setLocating] = useState(false)
  const [mapOpen, setMapOpen] = useState(false)
  function update(fields) {
    setDraft((d) => ({ ...d, ...fields }))
  }
  function locate() {
    if (!navigator.geolocation) return setError('Location is unavailable. Try Pick on map.')
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        update({ lat: coords.latitude, lng: coords.longitude })
        setLocating(false)
        setMapOpen(true)
      },
      () => {
        setLocating(false)
        setError('Could not get your GPS location. Tap Pick on map to choose manually.')
      },
    )
  }
  async function handleLogout() {
    setBusy(true)
    setError('')
    try {
      await logout()
    } catch (err) {
      setError(err.message || 'Could not sign out. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  async function submit(e) {
    e.preventDefault()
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
        tab === 'login'
          ? 'Welcome back'
          : tab === 'signup'
            ? 'Create an account'
            : 'Your preferences'
      }
      close={close}
    >
      <form onSubmit={submit}>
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
                type="password"
                minLength={8}
                maxLength={128}
                placeholder="At least 8 characters"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
            <small>Signing in opens the cart saved to that account.</small>
          </>
        )}
        {tab !== 'login' && (
          <>
            {me.email && <p>{me.email}</p>}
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
                      address: 'City centre',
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
                required
                maxLength="180"
                onChange={(e) =>
                  update({ address: e.target.value, lat: undefined, lng: undefined })
                }
              />
            </label>
            <div className="location-line row between">
              <small>{draft.lat != null ? 'Using your map pin' : 'ETA from city centre'}</small>
              <span className="row" style={{ gap: '12px' }}>
                <button className="link" type="button" onClick={() => setMapOpen(true)}>
                  <MapPin size={15} /> Pick on map
                </button>
                <button className="link" type="button" onClick={locate} disabled={locating}>
                  <LocateFixed size={15} /> {locating ? 'Locating…' : 'Use GPS'}
                </button>
              </span>
            </div>
            {mapOpen && (
              <MapPicker
                city={draft.city}
                initialLat={draft.lat}
                initialLng={draft.lng}
                onCancel={() => setMapOpen(false)}
                onConfirm={({ lat, lng, address }) => {
                  update({ lat, lng, address })
                  setMapOpen(false)
                  setError('')
                }}
              />
            )}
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
        {error && <div role="alert">{error}</div>}
        <button className="primary" disabled={busy}>
          {tab === 'login' ? 'Sign in' : tab === 'signup' ? 'Create account' : 'Save preferences'}
        </button>
        {tab === 'profile' && me.email && (
          <button type="button" className="text-link" disabled={busy} onClick={handleLogout}>
            <LogOut size={16} /> Sign out
          </button>
        )}
        {!me.email && (
          <button
            type="button"
            className="text-link"
            onClick={() => {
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
