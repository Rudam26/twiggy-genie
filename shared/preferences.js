// Use India time for all six delivery cities, regardless of the device or host time zone.
export function mealAt(time = Date.now()) {
  const hour = new Date(time + 330 * 60000).getUTCHours()
  return hour < 11 ? 'breakfast' : hour < 16 ? 'lunch' : hour < 18 ? 'snack' : 'dinner'
}

function mostFrequent(values) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

export function preferences(orders, profile, meal = mealAt()) {
  const recent = orders.filter(
    (o) =>
      o.city === profile.city &&
      o.status !== 'CANCELLED' &&
      o.created_at > (profile.rememberSince ?? 0),
  )
  if (!recent.length) return null
  const forMeal = recent.filter((o) => mealAt(o.created_at) === meal)
  return {
    restaurant: mostFrequent(recent.map((o) => o.restaurant.name)),
    cuisine: mostFrequent(recent.map((o) => o.restaurant.cuisine)),
    spend: Math.round(recent.reduce((sum, o) => sum + o.total, 0) / recent.length),
    spice: mostFrequent(recent.flatMap((o) => o.items.map((d) => d.spice_level))),
    meal,
    mealCuisine: mostFrequent(forMeal.map((o) => o.restaurant.cuisine)),
  }
}

// Rank only dishes already returned by the filtered catalogue.
export function preferenceScore(dish, quantity, memory) {
  if (!memory) return 0
  const r = dish.restaurant
  const distance = Math.abs(dish.price * quantity - memory.spend)
  return (
    (r.cuisine === memory.mealCuisine ? 1 : 0) +
    (r.cuisine === memory.cuisine ? 0.6 : 0) +
    (r.name === memory.restaurant ? 0.6 : 0) +
    (dish.spice_level === memory.spice ? 0.4 : 0) +
    0.3 * Math.max(0, 1 - distance / Math.max(1, memory.spend))
  )
}
