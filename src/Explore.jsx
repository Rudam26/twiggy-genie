import React, { useState, useEffect } from 'react'
import { Heart, ChevronRight, Plus, CloudSun, Search, ArrowLeft, Info } from 'lucide-react'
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
  const [restaurantView, setRestaurantView] = useState(false)
  const [menuFilter, setMenuFilter] = useState('')
  const [showCredit, setShowCredit] = useState(false)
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
  const current = rows?.find((r) => r.id === selected)
  const query = (current ? menuFilter : filter).trim().toLowerCase()
  const match = (s) => s.toLowerCase().includes(query)
  const order = current && sort === 'distance' ? 'rating' : sort
  const compare = (a, b) => (order === 'rating' ? b.rating - a.rating : a[order] - b[order])
  const list = (rows ?? [])
    .flatMap((r) => {
      if (current && r.id !== selected) return []
      const dishes = r.dishes
        .filter(
          (d) =>
            (!current || match(d.name)) &&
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
  const restaurants = current ? [] : list.filter((r) => match(r.name) || match(r.cuisine))
  const dishes =
    current || !query
      ? []
      : list
          .flatMap((r) =>
            r.dishes.filter((d) => match(d.name)).map((d) => ({ dish: d, restaurant: r })),
          )
          .sort(
            (a, b) =>
              Number(b.restaurant.is_open) - Number(a.restaurant.is_open) ||
              (sort === 'distance' ? compare(a.restaurant, b.restaurant) : compare(a.dish, b.dish)),
          )
  const mixed = dishes.length > 0 && restaurants.length > 0
  const showDishes = dishes.length > 0 && (!mixed || !restaurantView)
  function openMenu(r) {
    setMenuFilter('')
    select(r.id)
  }
  function search(value) {
    if (current) return setMenuFilter(value)
    setRestaurantView(false)
    setFilter(value)
  }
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
  function dishRow(d, r, variant = false) {
    const overBudget = me.cart.restaurant?.id === r.id && me.cart.total + d.price > me.cart.budget
    const reason = !r.is_open ? 'Closed' : overBudget ? 'Over remaining budget' : 'Add to cart'
    return (
      <div className="listing row" key={d.id}>
        <div className="grow">
          <strong>{variant ? 'Option ' + d.id : d.name}</strong>
          {!current && (
            <button className="link dish-restaurant" onClick={() => openMenu(r)}>
              {r.name} · {r.distance.toFixed(1)} km <ChevronRight size={13} />
            </button>
          )}
          <small>
            ₹{d.price} · {r.is_open ? d.eta_minutes + ' min' : 'Closed'} · ★ {d.rating}
            {(variant || !current) && ' · ' + d.prep_minutes + ' min prep'}
          </small>
          <small>
            {d.veg_type} · Spice {d.spice_level}/5 {d.jain_friendly ? ' · Jain' : ''}
          </small>
          <small>
            {d.allergens.length ? d.allergens.map(display).join(', ') : 'No allergens listed'}
          </small>
        </div>
        {heart(d)}
        <button
          className="icon add-dish"
          disabled={busy || !r.is_open || overBudget}
          title={reason}
          aria-label={'Add ' + d.name + (current ? '' : ' from ' + r.name)}
          onClick={() => send('Add ' + d.name, { restaurant_id: r.id, dish_id: d.id, quantity: 1 })}
        >
          <Plus size={18} />
        </button>
      </div>
    )
  }
  return (
    <Modal title={current?.name ?? 'Explore ' + p.city} close={close}>
      {current && (
        <button autoFocus className="link" onClick={() => select('')}>
          <ArrowLeft size={15} /> {filter.trim() ? 'Back to results' : 'All restaurants'}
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
              value={current ? menuFilter : filter}
              aria-label={current ? 'Search this menu' : 'Search menus'}
              placeholder={current ? 'Search this menu' : 'Search restaurants, dishes or cuisines'}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <div className="browse-controls">
            <select aria-label="Filter diet" value={diet} onChange={(e) => setDiet(e.target.value)}>
              <option value="">My diet</option>
              <option value="veg">Veg</option>
              <option value="jain">Jain</option>
            </select>
            <select aria-label="Sort by" value={order} onChange={(e) => setSort(e.target.value)}>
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
                <button className="link suggestion" onClick={() => search(usual)}>
                  From your orders · {usual} <ChevronRight size={14} />
                </button>
              )}
              {idea && (
                <div className="forecast">
                  <button onClick={() => search(idea.name)}>
                    <CloudSun size={19} />
                    {weather.temperature}°C{weather.wet ? ' · Rain' : ''} · Try {idea.name}
                  </button>
                  <a
                    className="weather-info"
                    aria-label="Weather details"
                    href="#weather-credit"
                    aria-expanded={showCredit}
                    aria-controls="weather-credit"
                    onClick={(e) => {
                      e.preventDefault()
                      setShowCredit(!showCredit)
                    }}
                  >
                    <Info size={16} />
                  </a>
                  <small id="weather-credit" hidden={!showCredit}>
                    City-centre weather from Open-Meteo, rounded to the nearest degree.{' '}
                    <a
                      href="https://creativecommons.org/licenses/by/4.0/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      CC BY 4.0
                    </a>
                  </small>
                </div>
              )}
            </>
          )}
          <small>
            Menus respect your diet, allergies and budget. Distances are from{' '}
            {p.lat == null ? 'the city centre' : 'your pin'}.
          </small>
          {mixed && (
            <div className="result-switch" role="group" aria-label="Search results">
              <button aria-pressed={showDishes} onClick={() => setRestaurantView(false)}>
                Dishes · {dishes.length}
              </button>
              <button aria-pressed={!showDishes} onClick={() => setRestaurantView(true)}>
                Restaurants · {restaurants.length}
              </button>
            </div>
          )}
          {showDishes && (
            <section className="dish-results">
              {!mixed && <h3>Matching dishes · {dishes.length}</h3>}
              {dishes.map(({ dish, restaurant }) => dishRow(dish, restaurant))}
            </section>
          )}
          {query && !mixed && restaurants.length > 0 && (
            <h3 className="restaurant-results">Restaurants · {restaurants.length}</h3>
          )}
          {!showDishes &&
            restaurants.map((r) => (
              <div key={r.id} className="listing row">
                <button className="restaurant-pick" onClick={() => openMenu(r)}>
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
                  {group.map((d) => dishRow(d, current, group.length > 1))}
                </section>
              ))}
            </>
          )}
          {(current ? !variants.size : !restaurants.length && !dishes.length) && (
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
