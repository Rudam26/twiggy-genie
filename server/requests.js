import { parse, quantity } from './language.js'

export function normalizeSpeech(value) {
  return value
    .replace(/[’‘]/g, "'")
    .replace(/[०-९]/g, (n) => String('०१२३४५६७८९'.indexOf(n)))
    .replace(/मूंगफली|मूँगफली/g, 'peanut')
    .replace(/दूध/g, 'milk')
    .replace(/अंडे|अंडा/g, 'egg')
    .replace(/चिकन/g, 'chicken')
    .replace(/बिना/g, 'without')
    .replace(/जैन/g, 'jain')
    .replace(/मसाला डोसा/g, 'masala dosa')
    .replace(/डोसा|दोसा|डोसे/g, 'dosa')
    .replace(/इडली/g, 'idli')
    .replace(/पनीर/g, 'paneer')
    .replace(/बिरयानी/g, 'biryani')
    .replace(/चावल/g, 'rice')
    .replace(/और/g, 'and')
    .replace(/नहीं चाहिए/g, 'nahi')
    .replace(/ऑर्डर (?:करो|कर दो)/g, 'order')
    .replace(/दो लोगों के लिए/g, 'for two')
    .replace(/एक/g, 'one')
    .replace(/दो/g, 'two')
    .replace(/तीन/g, 'three')
    .replace(/चार/g, 'four')
    .replace(/(?:bhai|yaar)[, ]+/g, '')
    .replace(/^(?:actually[, ]+)?(?:just )?add (?:another|one more)(?: one)?$/, 'ek aur')
    .replace(/^(?:just |how about just )?one then$/, 'make it one')
    .replace(
      /\b(two|2) (dosas?|idlis?|biryanis?|parathas?|rolls?)[, ]+(?:and )?then (?:remove|take off) one$/,
      'one $2',
    )
    .replace(/(?:\bdo not|\bdon't|\bcannot|\bcan't) (eat|have|want|tolerate) any /g, "don't $1 ")
    .replace(/\b(chicken|egg|peanut|milk|soy|dairy|meat) (?:nahi|mat)(?: chahiye)?\b/g, 'no $1')
}
export function interpret(text, raw) {
  const stop =
    /\b(?:don'?t|do not|never|stop|no need to|please don't|not going to)\s+(?:please |actually )?(?:order(?:ing)?|plac(?:e|ing)|add(?:ing)?|send|buy|make|change|remove|confirm|put|get|checkout|include|cancel|clear|swap|replace|undo)\b|\bchanged my mind\b|\b(?:do not|don'?t|never) (?:want|need) (?:you )?to (?:add|order|buy|confirm|change|send|place)\b|^cancel (?:it|this)$|^(?:no thanks|not yet|wait|hold on|not now)\b/.test(
      text,
    )
  const question =
    /^(?:please )?(?:how much|how spicy|how long|how many|what|which|when|where|why|is |are |does |do you |do these |do they |can i (?:see|eat|have a look)|could i see|can you tell|tell me|compare|price of|cost of|what about|kya |kitna |कितना|क्या)|\b(?:price|cost|ingredients?|contains?|allergens?|compare|comparison|difference)\b/.test(
      text,
    ) ||
    (/\?\s*$/.test(raw) &&
      !/\b(?:order|add|get me|bring|give me|send me|make it|change|remove)\b/.test(text))
  const browse =
    question ||
    /\b(?:show|browse|options|find|list|suggest|recommend|recommendations|menu|explore|ideas|picks|compare|alternatives|dikha|suggestions|choices)\b/.test(
      text,
    )
  return { stop, question, browse }
}
export function reference(text, options) {
  const ordinal = text.match(
    /\b(first|second|third|fourth|fifth|sixth)\b|(?:option|number|#)\s*(\d+)/,
  )
  if (!options?.length) return null
  if (ordinal)
    return (
      options[
        ordinal[2]
          ? Number(ordinal[2]) - 1
          : ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'].indexOf(ordinal[1])
      ] ?? false
    )
  const sort = /cheapest|least expensive|sabse sasta|सबसे सस्ता/.test(text)
    ? 'price'
    : /fastest|quickest/.test(text)
      ? 'eta_minutes'
      : /highest[ -]rated|best rated/.test(text)
        ? 'rating'
        : null
  if (!sort) return null
  return [...options].sort((a, b) =>
    sort === 'rating' ? b.rating - a.rating : a[sort] - b[sort],
  )[0]
}
export function describe(d) {
  return (
    d.name +
    ' · ₹' +
    d.price +
    ' · ' +
    d.eta_minutes +
    ' min · spice ' +
    d.spice_level +
    '/5. ' +
    (d.allergens.length
      ? 'Listed allergens: ' + d.allergens.join(', ').replaceAll('_', ' ') + '.'
      : 'No allergens listed.')
  )
}
export function mealParts(parsed) {
  const parts = parsed.clean
    .split(/\s*(?:,?\s+\band\b|\bplus\b|\baur\b|[+&,])\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
  if (parts.length < 2) return []
  return parts
    .map((part) => ({
      query: parse(part, 'None').filters.query,
      quantity: quantity(part) ?? 1,
      part,
    }))
    .filter(
      (p) =>
        p.query ||
        (!/^(?:under|below|within|budget|no |i |without|up to|at most|less than|please|something |whatever |make |extra |deliver|in |for |veg|jain|spicy|mild|gluten|dairy|only |(?:₹|rs\.?|\d+)\s*(?:ke|se|rupees?|rs|minutes?|$))/.test(
          p.part,
        ) &&
          /[a-z]/.test(p.part)),
    )
}
// Every matching restaurant contributes its least expensive eligible variant.
// Intersect restaurants so a partial meal is never added.
export async function planMeal(parts, filters, remaining, unitPrice, call) {
  let combos
  for (const part of parts) {
    const { restaurants } = await call('search_restaurants', {
      ...filters,
      query: part.query,
      sort_by: 'price',
      max_price: Math.min(unitPrice ?? remaining, Math.floor(remaining / part.quantity)),
    })
    const next = new Map()
    for (const { matches, ...restaurant } of restaurants) {
      const old = combos?.get(restaurant.id)
      if (combos && !old) continue
      const d = matches[0]
      const total = (old?.total ?? 0) + d.price * part.quantity
      if (total <= remaining)
        next.set(restaurant.id, {
          restaurant,
          total,
          lines: [...(old?.lines ?? []), { ...d, quantity: part.quantity }],
        })
    }
    combos = next
    if (!combos.size) break
  }
  return [...combos.values()].sort(
    (a, b) => a.total - b.total || b.restaurant.rating - a.restaurant.rating,
  )[0]
}
