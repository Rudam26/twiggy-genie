import { z } from 'zod'
import { user, one, run, atomic, opaque, hash, Problem } from './db.js'
import { cart, menu, edit, allowed, limits, suitable, items, contributions } from './commerce.js'

export function breakdown(host) {
  const totals = new Map()
  for (const { guest, dish, qty } of contributions(host)) {
    const d = items.get(dish)
    if (!totals.has(guest))
      totals.set(guest, {
        label: user(guest).profile.displayName || 'Guest ' + (totals.size + 1),
        subtotal: 0,
        lines: [],
      })
    const member = totals.get(guest)
    member.subtotal += qty * d.price
    member.lines.push({ name: d.name, qty })
  }
  return [...totals.values()]
}

export function invite(id) {
  if (!cart(user(id)).items.length) throw new Problem('Choose a dish to start a group cart.')
  const code = opaque()
  run('INSERT OR REPLACE INTO invites VALUES(?,?,?)', id, hash(code), Date.now() + 1800000)
  return { code }
}
export function revoke(id) {
  run('DELETE FROM invites WHERE user_id=?', id)
}

// Guests can see only their own contributions and the eligible menu.
export function join(guestId, body) {
  const { code, dish_id, details, remove } = z
    .strictObject({
      code: z.string().length(64),
      details: z.boolean().optional(),
      remove: z.boolean().optional(),
      dish_id: z
        .string()
        .regex(/^D\d{4}$/)
        .optional(),
    })
    .parse(body)
  return atomic(() => {
    const row = one(
      'SELECT user_id FROM invites WHERE digest=? AND expires>?',
      hash(code),
      Date.now(),
    )
    if (!row) throw new Problem('This group link has expired or been closed.', 404)
    const host = user(row.user_id),
      guest = user(guestId)
    const current = cart(host)
    const mine = contributions(host.id).filter((r) => r.guest === guest.id)
    if (remove) {
      const own = mine.find((d) => d.dish === dish_id)
      if (!own) throw new Problem('You can only remove your own portions.')
      if (own.qty === 1)
        run(
          'DELETE FROM contributions WHERE host=? AND guest=? AND dish=?',
          host.id,
          guest.id,
          dish_id,
        )
      else
        run(
          'UPDATE contributions SET qty=qty-1 WHERE host=? AND guest=? AND dish=?',
          host.id,
          guest.id,
          dish_id,
        )
      edit(host, { action: 'decrement', dish_id }, { guest: true })
      return { removed: true }
    }
    const { restaurant, dishes } = menu(host, {
      restaurant_id: current.restaurant.id,
      max_price: current.budget - current.total,
    })
    const guestLimits = limits(guest.id)
    const subtotal = mine.reduce((n, line) => n + line.qty * items.get(line.dish).price, 0)
    const choices = dishes.filter(
      (d) =>
        suitable(d, guestLimits) &&
        subtotal + d.price <= Math.min(guest.profile.budget, guestLimits.cap ?? Infinity) &&
        allowed(d, guest.profile.diet) &&
        !d.allergens.some((a) => guest.profile.allergens.includes(a)),
    )
    if (dish_id) {
      if (!choices.some((d) => d.id === dish_id))
        throw new Problem('This dish is no longer available for the group.')
      edit(host, { dish_id }, { guest: true })
      run(
        'INSERT INTO contributions VALUES(?,?,?,1) ON CONFLICT(host,guest,dish) DO UPDATE SET qty=qty+1',
        host.id,
        guest.id,
        dish_id,
      )
      return { added: true }
    }
    return {
      name: restaurant.name,
      city: restaurant.city,
      dishes: choices,
      ...(details
        ? {
            mine: mine.map(({ dish, qty }) => ({
              id: dish,
              qty,
              name: items.get(dish).name,
              price: items.get(dish).price,
            })),
          }
        : {}),
    }
  })
}
