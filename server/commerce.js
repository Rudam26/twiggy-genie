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
export function limits(id) {
  return JSON.parse(
    one('SELECT rules FROM cart_limits WHERE user_id=?', id)?.rules ?? '{"exclude_allergens":[]}',
  )
}
export function setLimits(id, { cap, unitPrice, diet, noChicken, exclude_allergens = [] } = {}) {
  const rules = JSON.stringify({ cap, unitPrice, diet, noChicken, exclude_allergens })
  if (JSON.stringify(limits(id)) === rules) return
  run('INSERT OR REPLACE INTO cart_limits VALUES(?,?)', id, rules)
  run('DELETE FROM confirmations WHERE user_id=?', id)
}
export function suitable(d, rules) {
  return (
    allowed(d, rules.diet ?? 'nonveg') &&
    d.price <= (rules.unitPrice ?? Infinity) &&
    !(rules.noChicken && /\bchicken\b/i.test(d.name)) &&
    !d.allergens.some((a) => rules.exclude_allergens.includes(a))
  )
}
function guard(u, snapshot) {
  const rules = limits(u.id)
  if (snapshot.total > rules.cap)
    throw new Problem(
      'That exceeds your ₹' + rules.cap + ' chat budget. Reduce quantity or start a new chat.',
    )
  if (snapshot.items.some((d) => !suitable(d, rules)))
    throw new Problem(
      'This conflicts with your chat diet or allergies. Remove the item or start a new chat.',
    )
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
function matches(r, p, f, rules) {
  const minutes = travel(r, p)
  const q = f.query?.toLowerCase().trim() || ''
  // "Biryani Express 31" serves desserts. A dish query must never match a shop name by accident.
  const matchRestaurant = [r.name, r.cuisine, r.id].some((v) => v.toLowerCase() === q)
  return menus.get(r.id).flatMap((d) => {
    const eta_minutes = d.prep_minutes + minutes
    if (
      !suitable(d, rules) ||
      d.price > rules.cap ||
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
  const rules = limits(u.id)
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
      const ds = matches(r, p, f, rules).sort((a, b) => {
        const first =
          f.sort_by === 'price' || f.sort_by === 'eta_minutes' ? a[f.sort_by] - b[f.sort_by] : 0
        return first || b.rating - a.rating || a.eta_minutes - b.eta_minutes
      })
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
    .sort((a, b) => {
      if (f.sort_by === 'price') return a.min_price - b.min_price
      if (f.sort_by === 'eta_minutes') return a.eta_minutes - b.eta_minutes
      if (f.sort_by === 'rating') return b.matches[0].rating - a.matches[0].rating
      return b.rating - a.rating || a.eta_minutes - b.eta_minutes
    })
  return { restaurants: restaurants.slice(0, f.limit ?? 20) }
}
export function menu(u, f) {
  const r = restaurant(f.restaurant_id, u.profile)
  return { restaurant: r, dishes: matches(r, u.profile, f, limits(u.id)) }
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
    budget: Math.min(u.profile.budget, limits(u.id).cap ?? Infinity),
    address: u.profile.address,
    city: u.profile.city,
  }
}
function mutate(u, { dish_id, quantity = 1, action = 'add', replace_dish_id }, keepInvite = false) {
  const reducing =
    action === 'remove' ||
    action === 'clear' ||
    (action === 'set' &&
      !replace_dish_id &&
      quantity <=
        (one('SELECT quantity FROM cart WHERE user_id=? AND dish_id=?', u.id, dish_id ?? '')
          ?.quantity ?? 0))
  if (action === 'clear') {
    run('DELETE FROM cart WHERE user_id=?', u.id)
  } else if (action === 'remove' || (action === 'set' && quantity === 0)) {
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
  if (!reducing) guard(u, updated)
  if ((!updated.items.length && !keepInvite) || replace_dish_id)
    run('DELETE FROM invites WHERE user_id=?', u.id)
  return updated
}
export function contributions(host) {
  return all('SELECT guest,dish,qty FROM contributions WHERE host=? ORDER BY rowid', host)
}
function reconcile(host, updated) {
  const left = new Map(updated.items.map((d) => [d.id, d.quantity]))
  for (const { guest, dish, qty } of contributions(host)) {
    const keep = Math.min(qty, left.get(dish) ?? 0)
    if (!keep)
      run('DELETE FROM contributions WHERE host=? AND guest=? AND dish=?', host, guest, dish)
    else if (keep !== qty)
      run(
        'UPDATE contributions SET qty=? WHERE host=? AND guest=? AND dish=?',
        keep,
        host,
        guest,
        dish,
      )
    left.set(dish, (left.get(dish) ?? 0) - keep)
  }
}
// Called inside the tool or route transaction. Never trust a client snapshot for undo.
export function edit(u, input, { guest = false, switching = false } = {}) {
  if (input.revision !== undefined && input.revision !== u.revision)
    throw new Problem('The cart changed. Review it before editing again.', 409)
  const before = cart(u)
  const snapshot = {
    lines: before.items.map((d) => ({ dish_id: d.id, quantity: d.quantity })),
    shares: contributions(u.id),
  }
  const undo = input.action === 'undo'
  let updated
  if (undo || input.action === 'batch' || switching) {
    const previous = undo
      ? one('SELECT snapshot FROM cart_undo WHERE user_id=? AND revision=?', u.id, u.revision)
      : null
    if (undo && !previous) throw new Problem('There is no current edit to undo.')
    const saved = previous && JSON.parse(previous.snapshot)
    const lines = undo ? saved.lines : switching ? [input] : input.lines
    if (!lines) throw new Problem('Provide the dishes for the meal.')
    if (undo || switching) {
      const sameRestaurant =
        undo &&
        lines.length > 0 &&
        before.restaurant?.id === items.get(lines[0].dish_id)?.restaurant_id
      updated = mutate(u, { action: 'clear' }, sameRestaurant)
      run('DELETE FROM contributions WHERE host=?', u.id)
    }
    for (const { dish_id, quantity } of lines) updated = mutate(user(u.id), { dish_id, quantity })
    if (undo)
      for (const { guest, dish, qty } of saved.shares)
        run('INSERT INTO contributions VALUES(?,?,?,?)', u.id, guest, dish, qty)
  } else if (input.action === 'decrement') {
    const line = before.items.find((d) => d.id === input.dish_id)
    if (!line) throw new Problem('Dish not in cart.')
    updated = mutate(u, { action: 'set', dish_id: line.id, quantity: line.quantity - 1 })
  } else updated = mutate(u, input)
  reconcile(u.id, updated)
  if (undo || guest) run('DELETE FROM cart_undo WHERE user_id=?', u.id)
  else
    run(
      'INSERT OR REPLACE INTO cart_undo VALUES(?,?,?)',
      u.id,
      updated.revision,
      JSON.stringify(snapshot),
    )
  return updated
}
export function preview(u, second = false) {
  const snapshot = cart(u)
  guard(u, snapshot)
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
  guard(u, snapshot)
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
    JSON.stringify({
      ...snapshot,
      destination: u.profile.lat == null ? centers[u.profile.city] : [u.profile.lat, u.profile.lng],
    }),
  )
  mutate(u, { action: 'clear' })
  setLimits(u.id)
  run('DELETE FROM contributions WHERE host=?', u.id)
  run('DELETE FROM cart_undo WHERE user_id=?', u.id)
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
