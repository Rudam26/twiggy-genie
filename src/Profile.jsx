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
                type="password"
                minLength={8}
                maxLength={128}
                placeholder="At least 8 characters"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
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
