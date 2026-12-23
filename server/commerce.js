import restaurants from '../data/restaurants.json' with { type: 'json' }
import dishes from '../data/dishes.json' with { type: 'json' }
import { all, one, run, atomic, user, invalidate, opaque, hash, Problem, centers } from './db.js'
import { randomUUID } from 'node:crypto'

// Never expose free-form restaurant descriptions to an assistant.
export const places = restaurants.map(({ description, ...safe }) => safe)
const menus = new Map(places.map((r) => [r.id, dishes.filter((d) => d.restaurant_id === r.id)]))
export const items = new Map(dishes.map((d) => [d.id, d]))
function restaurant(id, p) {
  const r = places.find((r) => r.id === id && r.city === p.city)
  if (!r) throw new Problem('Restaurant unavailable in ' + p.city + '.')
  return r
}
function travel(r, p) {
  const [lat, lng] = p.lat === undefined ? centers[p.city] : [p.lat, p.lng]
  const rad = Math.PI / 180
  const a =
    Math.sin(((lat - r.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(r.lat * rad) * Math.sin(((lng - r.lng) * rad) / 2) ** 2
  return Math.ceil((12742 * Math.asin(Math.sqrt(Math.min(a, 1))) * 60) / 25)
}
export function allowed(d, diet) {
  if (diet === 'jain') return d.veg_type === 'veg' && d.jain_friendly
  if (diet === 'eggetarian') return d.veg_type !== 'nonveg'
  return diet === 'nonveg' || d.veg_type === 'veg'
}
function checkDish(d, p) {
  if (!d) throw new Problem('Unknown dish.')
  const r = restaurant(d.restaurant_id, p)
  if (!r.is_open) throw new Problem(r.name + ' is closed.')
  if (!allowed(d, p.diet)) throw new Problem('This dish conflicts with your ' + p.diet + ' diet.')
  const conflict = d.allergens.find((a) => p.allergens.includes(a))
  if (conflict) throw new Problem('Blocked. This dish contains ' + conflict + '.')
  return r
}
function matches(r, p, f) {
  const minutes = travel(r, p)
  const q = f.query?.toLowerCase().trim() || ''
  // "Biryani Express 31" serves desserts. A dish query must never match a shop name by accident.
  const matchRestaurant = [r.name, r.cuisine, r.id].some((v) => v.toLowerCase() === q)
  return menus.get(r.id).flatMap((d) => {
    const eta_minutes = d.prep_minutes + minutes
    if (
      !allowed(d, p.diet) ||
      (f.veg && !allowed(d, 'veg')) ||
      !allowed(d, f.diet ?? 'nonveg') ||
      d.allergens.some((a) => p.allergens.includes(a) || f.exclude_allergens?.includes(a)) ||
      d.price > Math.min(p.budget, f.max_price ?? Infinity) ||
      d.price < (f.min_price ?? 0) ||
      d.spice_level < (f.min_spice ?? 0) ||
      d.spice_level > (f.max_spice ?? 5) ||
      eta_minutes > (f.max_eta_minutes ?? Infinity) ||
      (!matchRestaurant && !d.name.toLowerCase().includes(q) && d.id.toLowerCase() !== q)
    )
      return []
    return [{ ...d, eta_minutes }]
  })
}
export function search(u, f) {
  const p = u.profile
  if (f.city && f.city.toLowerCase() !== p.city.toLowerCase())
    throw new Problem('Change your delivery city in your profile first.')
  const restaurants = places
    .flatMap((r) => {
      if (
        r.city !== p.city ||
        (!r.is_open && !f.include_closed) ||
        r.rating < (f.min_rating ?? 0) ||
        !r.cuisine.toLowerCase().includes(f.cuisine?.toLowerCase() ?? '') ||
        (f.restaurant_id && f.restaurant_id !== r.id)
      )
        return []
      const ds = matches(r, p, f).sort(
        (a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes,
      )
      if (!ds.length) return []
      return [
        {
          ...r,
          eta_minutes: Math.min(...ds.map((d) => d.eta_minutes)),
          min_price: Math.min(...ds.map((d) => d.price)),
          matches: ds.slice(0, 3),
        },
      ]
    })
    .sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes)
  return { restaurants: restaurants.slice(0, f.limit ?? 20) }
}
export function menu(u, f) {
  const r = restaurant(f.restaurant_id, u.profile)
  return { restaurant: r, dishes: matches(r, u.profile, f) }
}
export function cart(u) {
  const lines = all('SELECT * FROM cart WHERE user_id=? ORDER BY rowid', u.id)
  let total = 0,
    eta_minutes = 0,
    place = null
  const products = lines.map((l) => {
    const d = items.get(l.dish_id)
    place = checkDish(d, u.profile)
    const eta = d.prep_minutes + travel(place, u.profile)
    eta_minutes = Math.max(eta_minutes, eta)
    total += d.price * l.quantity
    return { ...d, quantity: l.quantity, eta_minutes: eta }
  })
  if (total > u.profile.budget)
    throw new Problem(
      '₹' +
        total +
        ' exceeds your ₹' +
        u.profile.budget +
        ' budget. Change your budget in Profile or reduce the quantity.',
    )
  return {
    revision: u.revision,
    restaurant: place,
    items: products,
    total,
    eta_minutes,
    budget: u.profile.budget,
    address: u.profile.address,
    city: u.profile.city,
  }
}
export function edit(u, { dish_id, quantity = 1, action = 'add', replace_dish_id }) {
  if (action === 'clear') run('DELETE FROM cart WHERE user_id=?', u.id)
  else if (action === 'remove' || (action === 'set' && quantity === 0)) {
    if (!run('DELETE FROM cart WHERE user_id=? AND dish_id=?', u.id, dish_id).changes)
      throw new Problem('Dish not in cart.')
  } else {
    if (!quantity) throw new Problem('Choose a positive quantity.')
    const r = checkDish(items.get(dish_id), u.profile)
    if (
      replace_dish_id &&
      !run('DELETE FROM cart WHERE user_id=? AND dish_id=?', u.id, replace_dish_id).changes
    )
      throw new Problem('Dish to replace is missing.')
    const current = cart(u)
    if (current.restaurant && current.restaurant.id !== r.id)
      throw new Problem(
        'Your cart already has food from ' +
          current.restaurant.name +
          '. Clear it before changing restaurants.',
      )
    const qty =
      quantity +
      (action === 'add' ? (current.items.find((d) => d.id === dish_id)?.quantity ?? 0) : 0)
    if (qty > 50) throw new Problem('Limit of 50 per dish.')
    run('INSERT OR REPLACE INTO cart VALUES(?,?,?)', u.id, dish_id, qty)
  }
  invalidate(u.id)
  const updated = cart(user(u.id))
  if (!updated.items.length || replace_dish_id) run('DELETE FROM invites WHERE user_id=?', u.id)
  return updated
}
export function preview(u, second = false) {
  const snapshot = cart(u)
  if (!snapshot.items.length) throw new Problem('Your cart is empty.')
  const confirmation_id = opaque(),
    expires_at = Date.now() + 300000
  run(
    'INSERT OR REPLACE INTO confirmations VALUES(?,?,?,?,?)',
    u.id,
    hash(confirmation_id),
    u.revision,
    expires_at,
    Number(second),
  )
  return {
    ...snapshot,
    confirmation_id,
    expires_at,
    requires_double_confirmation: snapshot.total > 2000,
  }
}
export function place(u, f) {
  const c = one(
    'SELECT * FROM confirmations WHERE user_id=? AND digest=? AND revision=? AND expires>?',
    u.id,
    hash(f.confirmation_id),
    u.revision,
    Date.now(),
  )
  if (!c) throw new Problem('Invalid, used or expired confirmation. Preview the cart again.')
  const snapshot = cart(u)
  if (!snapshot.items.length) throw new Problem('Your cart is empty.')
  if (snapshot.total > 2000 && !c.second)
    return {
      requires_second_confirmation: true,
      ...preview(u, true),
      message:
        'Total exceeds ₹2,000. Ask the customer again and use the new confirmation ID only after a second yes.',
    }
  const id = randomUUID()
  run(
    'INSERT INTO orders(id,user_id,created,snapshot) VALUES(?,?,?,?)',
    id,
    u.id,
    Date.now(),
    JSON.stringify(snapshot),
  )
  edit(u, { action: 'clear' })
  const order = track(u, { order_id: id })
  return { requires_second_confirmation: false, order_id: id, status: order.status, order }
}
const stages = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']
export function status(row, now = Date.now()) {
  return row.cancelled
    ? 'CANCELLED'
    : stages[Math.max(0, Math.min(4, Math.floor((now - row.created) / 15000)))]
}
function order(row) {
  return {
    order_id: row.id,
    created_at: row.created,
    status: status(row),
    ...JSON.parse(row.snapshot),
  }
}
export function history(u) {
  return all('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 20', u.id).map(order)
}
export function track(u, { order_id }) {
  const row = order_id
    ? one('SELECT * FROM orders WHERE user_id=? AND id=?', u.id, order_id)
    : one('SELECT * FROM orders WHERE user_id=? ORDER BY created DESC LIMIT 1', u.id)
  if (!row) throw new Problem('No matching order found.', 404)
  return order(row)
}
export function cancel(u, f) {
  const o = track(u, f)
  if (!['PLACED', 'ACCEPTED'].includes(o.status))
    throw new Problem('This order can no longer be cancelled.')
  run('UPDATE orders SET cancelled=1 WHERE user_id=? AND id=?', u.id, o.order_id)
  return track(u, f)
}
export function updateProfile(id, p) {
  return atomic(() => {
    const before = user(id)
    if (before.profile.city !== p.city && cart(before).items.length)
      throw new Problem('Clear your cart before switching cities.')
    run('UPDATE users SET profile=? WHERE id=?', JSON.stringify(p), id)
    invalidate(id)
    cart(user(id))
    return p
  })
}
