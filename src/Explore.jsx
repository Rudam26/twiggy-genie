import React, { useState, useEffect } from 'react'
import { Heart, ChevronRight, Plus, CloudSun, Search, ArrowLeft } from 'lucide-react'
import { Modal, display } from './Profile.jsx'
import { CITY_CENTERS } from './MapPicker.jsx'
import L from 'leaflet'
import { preferences } from '../shared/preferences.js'

async function cityWeather(city, api) {
  const weather = await api('weather')
  if (weather) return weather
  // Shared hosting can exhaust a provider's IP quota. Retry once using the city centre.
  const [lat, lng] = CITY_CENTERS[city]
  const url =
    'https://api.open-meteo.com/v1/forecast?latitude=' +
    lat +
    '&longitude=' +
    lng +
    '&current=temperature_2m,precipitation'
  const response = await fetch(url, {
    signal: AbortSignal.timeout(4500),
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) return null
  const { current } = await response.json()
  if (!Number.isFinite(current?.temperature_2m)) return null
  return { temperature: Math.round(current.temperature_2m), wet: current.precipitation > 0 }
}
export function Explore({ me, api, close, send, Photo, onSave, busy }) {
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState('')
  const [diet, setDiet] = useState('')
  const [sort, setSort] = useState('rating')
  const [onlySaved, setOnlySaved] = useState(false)
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [weather, setWeather] = useState(null)
  const p = me.profile
  const fav = p.favourites ?? []
  useEffect(() => {
    api('explore')
      .then(setRows)
      .catch((e) => setError(e.message))
    cityWeather(p.city, api)
      .then(setWeather)
      .catch(() => {})
  }, [])
  const pin = p.lat == null ? CITY_CENTERS[p.city] : [p.lat, p.lng]
  const query = filter.toLowerCase().trim()
  const match = (s) => s.toLowerCase().includes(query)
  const compare = (a, b) => (sort === 'rating' ? b.rating - a.rating : a[sort] - b[sort])
  const list = (rows ?? [])
    .flatMap((r) => {
      const full = match(r.name) || match(r.cuisine)
      const dishes = r.dishes
        .filter(
          (d) =>
            (full || match(d.name)) &&
            (!diet || (d.veg_type === 'veg' && (diet !== 'jain' || d.jain_friendly))) &&
            (!onlySaved || fav.includes(r.id) || fav.includes(d.id)),
        )
        .sort(compare)
      if (!dishes.length) return []
      return [
        {
          ...r,
          dishes,
          price: Math.min(...dishes.map((d) => d.price)),
          eta_minutes: Math.min(...dishes.map((d) => d.eta_minutes)),
          distance: L.latLng(pin).distanceTo([r.lat, r.lng]) / 1000,
        },
      ]
    })
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || compare(a, b))
  const current = rows?.find((r) => r.id === selected)
  const variants = new Map()
  for (const d of list.find((r) => r.id === selected)?.dishes ?? []) {
    if (!variants.has(d.name)) variants.set(d.name, [])
    variants.get(d.name).push(d)
  }
  const memory = preferences(me.orders, p)
  const usual = [memory?.mealCuisine, memory?.cuisine].find((cuisine) =>
    list.some((r) => r.is_open && r.cuisine === cuisine),
  )
  const warm = weather?.wet || weather?.temperature < 22
  const weatherPick = warm ? /dosa|biryani|paratha|curry|noodles/i : /custard|salad|rasmalai|fruit/i
  const idea =
    weather &&
    list
      .filter((r) => r.is_open)
      .flatMap((r) => r.dishes)
      .find((d) => weatherPick.test(d.name))
  function heart(d) {
    const saved = fav.includes(d.id)
    return (
      <button
        className="icon heart"
        aria-pressed={saved}
        aria-label={(saved ? 'Unsave ' : 'Save ') + d.name}
        disabled={saving}
        onClick={async () => {
          setSaving(true)
          try {
            onSave((await api('favourite', { id: d.id })).favourites)
          } catch (e) {
            setError(e.message)
          } finally {
            setSaving(false)
          }
        }}
      >
        <Heart size={17} fill={saved ? 'currentColor' : 'none'} />
      </button>
    )
  }
  return (
    <Modal title={current?.name ?? 'Explore ' + p.city} close={close}>
      {current && (
        <button className="link" onClick={() => select('')}>
          <ArrowLeft size={15} /> All restaurants
        </button>
      )}
      {error && <div role="alert">{error}</div>}
      {!rows && !error && <p>Loading menus…</p>}
      {rows && (
        <>
          <div className="finder">
            <Search size={17} />
            <input
              type="search"
              value={filter}
              aria-label="Search menus"
              placeholder="Search a dish, cuisine or restaurant"
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <div className="browse-controls">
            <select aria-label="Filter diet" value={diet} onChange={(e) => setDiet(e.target.value)}>
              <option value="">My diet</option>
              <option value="veg">Veg</option>
              <option value="jain">Jain</option>
            </select>
            <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="rating">Top rated</option>
              <option value="price">Lowest price</option>
              <option value="eta_minutes">Fastest</option>
              {!current && <option value="distance">Nearest</option>}
            </select>
            <button
              className="secondary heart"
              aria-pressed={onlySaved}
              onClick={() => setOnlySaved(!onlySaved)}
            >
              <Heart size={14} /> Saved
            </button>
          </div>
          {!current && !query && !onlySaved && (
            <>
              {usual && (
                <button className="link suggestion" onClick={() => setFilter(usual)}>
                  From your orders · {usual} <ChevronRight size={14} />
                </button>
              )}
              {idea && (
                <div className="forecast">
                  <button onClick={() => setFilter(idea.name)}>
                    <CloudSun size={19} />
                    {weather.temperature}°C{weather.wet ? ' · Rain' : ''} · Try {idea.name}
                  </button>
                  <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Open-Meteo
                  </a>
                </div>
              )}
            </>
          )}
          <small>
            Menus respect your diet, allergies and budget. Distances are from{' '}
            {p.lat == null ? 'the city centre' : 'your pin'}.
          </small>
          {!current &&
            list.map((r) => (
              <div key={r.id} className="listing row">
                <button
                  className="restaurant-pick"
                  onClick={() => {
                    select(r.id)
                    if (sort === 'distance') setSort('rating')
                  }}
                >
                  <Photo name={r.cuisine} />
                  <span>
                    <strong>{r.name}</strong>
                    <small>
                      {r.cuisine} · ★ {r.rating} · {r.distance.toFixed(1)} km
                    </small>
                    <small>
                      {r.is_open ? r.eta_minutes + ' min' : 'Closed'} · From ₹{r.price}
                    </small>
                  </span>
                </button>
                {heart(r)}
                <ChevronRight size={16} />
              </div>
            ))}
          {current && (
            <>
              <div className="row between">
                <p>
                  {current.is_open ? 'Open' : 'Closed'} · {current.open_hours}
                </p>
                {heart(current)}
              </div>
              {me.cart.restaurant && me.cart.restaurant.id !== selected && (
                <small>Choosing a dish here will ask you to switch restaurants first.</small>
              )}
              {[...variants].map(([name, group]) => (
                <section className="variants" key={name}>
                  {group.length > 1 && (
                    <h4>
                      {name} · {group.length} choices
                    </h4>
                  )}
                  {group.map((d) => (
                    <div className="listing row" key={d.id}>
                      <div className="grow">
                        <strong>{group.length > 1 ? 'Option ' + d.id : d.name}</strong>
                        <small>
                          ₹{d.price} · {d.eta_minutes} min · ★ {d.rating}
                          {group.length > 1 && ' · ' + d.prep_minutes + ' min prep'}
                        </small>
                        <small>
                          {d.veg_type} · Spice {d.spice_level}/5 {d.jain_friendly ? ' · Jain' : ''}
                        </small>
                        <small>
                          {d.allergens.length
                            ? d.allergens.map(display).join(', ')
                            : 'No allergens listed'}
                        </small>
                      </div>
                      {heart(d)}
                      <button
                        className="icon add-dish"
                        disabled={
                          busy ||
                          !current.is_open ||
                          (me.cart.restaurant?.id === selected &&
                            me.cart.total + d.price > me.cart.budget)
                        }
                        title={
                          me.cart.restaurant?.id === selected &&
                          me.cart.total + d.price > me.cart.budget
                            ? 'Over remaining budget'
                            : 'Add to cart'
                        }
                        aria-label={'Add ' + d.name}
                        onClick={() =>
                          send('Add ' + d.name, {
                            restaurant_id: current.id,
                            dish_id: d.id,
                            quantity: 1,
                          })
                        }
                      >
                        <Plus size={18} />
                      </button>
                    </div>
                  ))}
                </section>
              ))}
            </>
          )}
          {(!list.length || (current && !list.some((r) => r.id === selected))) && (
            <p>
              {onlySaved
                ? 'No matching favourites. Tap a heart to save a dish or restaurant.'
                : 'No matches. Try clearing your search or filters.'}
            </p>
          )}
        </>
      )}
    </Modal>
  )
}
