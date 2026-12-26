import { z } from 'zod'
import { user, one, run, atomic, opaque, hash, Problem } from './db.js'
import { cart, menu, edit, allowed, limits, suitable } from './commerce.js'

export function invite(id) {
  if (!cart(user(id)).items.length) throw new Problem('Choose a dish to start a group cart.')
  const code = opaque()
  run('INSERT OR REPLACE INTO invites VALUES(?,?,?)', id, hash(code), Date.now() + 1800000)
  return { code }
}
export function revoke(id) {
  run('DELETE FROM invites WHERE user_id=?', id)
}

// A link only permits menu lookup and single-portion additions. Do not return the host's cart.
export function join(guestId, body) {
  const { code, dish_id } = z
    .strictObject({
      code: z.string().length(64),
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
    const { restaurant, dishes } = menu(host, {
      restaurant_id: current.restaurant.id,
      max_price: current.budget - current.total,
    })
    const guestLimits = limits(guest.id)
    const choices = dishes.filter(
      (d) =>
        suitable(d, guestLimits) &&
        d.price <= Math.min(guest.profile.budget, guestLimits.cap ?? Infinity) &&
        allowed(d, guest.profile.diet) &&
        !d.allergens.some((a) => guest.profile.allergens.includes(a)),
    )
    if (dish_id) {
      if (!choices.some((d) => d.id === dish_id))
        throw new Problem('This dish is no longer available for the group.')
      edit(host, { dish_id })
      return { added: true }
    }
    return { name: restaurant.name, city: restaurant.city, dishes: choices }
  })
}
