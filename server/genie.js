import { groqEnabled, runGroq } from './groq.js'
import { classify, parse } from './language.js'
import { connect } from './tools.js'
import { Problem, hash, user } from './db.js'
import { history, places, allowed } from './commerce.js'

const chats = new Map(),
  active = new Set()
const reply = (kind, text, details = {}) => ({ kind, text, ...details })
const ask = (text) => reply('clarify', text)
const refuse = (text) => reply('refuse', text)
const money = (n) => '₹' + n.toLocaleString('en-IN')
const unique = (ds) =>
  ds.filter((d, i) => ds.findIndex((x) => x.name.split(' (')[0] === d.name.split(' (')[0]) === i)
const yes =
  /^(?:yes|yes please|yes place (?:it|order|the order)|confirm|haan|han|ha|haan ji|place (?:it|order|the order))$/
function summary(data, again = false) {
  const { confirmation_id, expires_at, requires_double_confirmation, ...cart } = data
  const lines = cart.items.map((d) => d.quantity + ' × ' + d.name).join(', ')
  const question = again
    ? 'This is over ₹2,000. Please say yes a second time to place it.'
    : 'Shall I place this order?'
  return reply(
    again ? 'second' : 'preview',
    lines +
      ' from ' +
      cart.restaurant.name +
      ' for ' +
      money(cart.total) +
      '. About ' +
      cart.eta_minutes +
      ' minutes to ' +
      cart.address +
      ', ' +
      cart.city +
      '. ' +
      question,
    { cart },
  )
}
function suitable(d, limits) {
  return (
    allowed(d, limits.diet ?? 'nonveg') &&
    !(limits.noChicken && /\bchicken\b/i.test(d.name)) &&
    !d.allergens.some((a) => limits.exclude_allergens.includes(a))
  )
}
async function decide(u, text, state, call, selection, rawText = text, useGroq = true) {
  const p = u.profile
  const previous = state.pending
  const followup = state.followup
  delete state.pending
  delete state.followup
  if (/\b(?:no|without|avoid|skip|exclude) chicken\b/.test(text)) state.noChicken = true
  if (yes.test(text) && followup?.review) text = 'review my cart'
  if (yes.test(text) && followup?.restaurant)
    text = 'order from ' + followup.restaurant.toLowerCase()
  const index = ['first', 'second', 'third', 'fourth'].findIndex((n) =>
    new RegExp('^(?:the |add |get )?' + n + '(?: one)?$').test(text),
  )
  if (index >= 0 && followup?.choices?.[index]) selection = followup.choices[index]
  const preview = async () => {
    const data = await call('preview_order')
    if (data.total > (state.cap ?? p.budget) || data.items.some((d) => !suitable(d, state)))
      return refuse(
        'This cart conflicts with your chat preferences. Please edit it before checkout.',
      )
    state.pending = data.confirmation_id
    return summary(data)
  }
  if (yes.test(text)) {
    if (!previous) {
      state.followup = { review: true }
      return ask('I need to show you a fresh preview first. Would you like to review your cart?')
    }
    const result = await call('place_order', { confirmation_id: previous })
    if (result.requires_second_confirmation) {
      state.pending = result.confirmation_id
      return summary(result, true)
    }
    state.cap = state.diet = undefined
    delete state.noChicken
    state.exclude_allergens = []
    state.history = []
    return reply(
      'placed',
      'Order placed! I’ll keep you updated here as your food makes its way to you.',
      { order: result.order },
    )
  }
  if (/^(no|no thanks|nope|stop|nahi|cancel|not now)$/.test(text))
    return reply('declined', 'Nothing placed. You can still edit your cart.')
  if (/^(cancel (my |the )?(last |latest )?order|order cancel karo)$/.test(text)) {
    const o = await call('track_order')
    return reply('cancelled', 'Your order has been cancelled.', {
      order: await call('cancel_order', { order_id: o.order_id }),
    })
  }
  const intent = await classify(text)
  if (/track|order status|where.*(food|order)|kab aayega/.test(text) || intent === 'tracking') {
    const order = await call('track_order')
    return reply(
      'track',
      'Your latest order is ' + order.status.toLowerCase().replaceAll('_', ' ') + '.',
      { order },
    )
  }
  if (/^(clear|empty)( my| the)? cart$/.test(text)) {
    await call('add_to_cart', { action: 'clear' })
    state.cap = state.diet = undefined
    delete state.noChicken
    state.exclude_allergens = []
    state.history = []
    return reply('empty', 'Your cart is clear. What sounds good?')
  }
  const current = await call('view_cart')
  if (
    /^(checkout|preview( order)?|review( my| the)? (order|cart)|view cart|show (my )?cart|order now)$/.test(
      text,
    )
  )
    return preview()
  if (selection) {
    const { dishes } = await call('get_menu', { restaurant_id: selection.restaurant_id })
    const dish = dishes.find((d) => d.id === selection.dish_id)
    if (!dish || !suitable(dish, state)) return refuse('This dish doesn’t match your preferences.')
    if (current.total + dish.price > (state.cap ?? p.budget))
      return refuse('This would exceed your budget. Try a lower priced option.')
    await call('add_to_cart', { dish_id: dish.id })
    return preview()
  }
  const swap = /\b(swap|replace|instead|less spicy|milder|kam teekha)\b/.test(text)
  const change =
    /^(?:make (?:it|that)|change (?:it )?to|set to|quantity|double it|ek aur|do kar do)\b/.test(
      text,
    ) && !swap
  const remove = /^(remove|delete|take out)\b/.test(text)
  if (
    useGroq &&
    groqEnabled() &&
    !change &&
    !swap &&
    !remove &&
    !followup?.qty &&
    !followup?.restaurant
  ) {
    const parsed = parse(text, 'None')
    const isUsual = /\busual\b|repeat my|last meal|reorder/.test(text) || intent === 'usual'
    const isMismatch = /\b(?:from|at) [a-z ]+ \d+\b(?!\s*min)/.test(text) && !parsed.place
    if (!isUsual && !isMismatch) {
      if (parsed.filters.diet) state.diet = parsed.filters.diet
      if (parsed.cap !== undefined) state.cap = Math.min(p.budget, parsed.cap)
      state.exclude_allergens = [
        ...new Set([...state.exclude_allergens, ...parsed.filters.exclude_allergens]),
      ]
      let mutated = false
      try {
        const result = await runGroq({
          user: u,
          rawText,
          text,
          filters: parsed.filters,
          state,
          call,
          current,
          summary,
          suitable,
          reply,
          onMutate: () => {
            mutated = true
          },
        })
        return { ...result, engine: 'groq' }
      } catch (err) {
        console.warn('[groq fallback]', err.code || 'groq_error')
        if (mutated) {
          const check = await call('view_cart')
          return check.items.length
            ? { ...(await preview()), engine: 'groq' }
            : { ...reply('empty', 'Your cart is updated.'), engine: 'groq' }
        }
        const fallback = await decide(u, text, state, call, selection, rawText, false)
        return { ...fallback, fallback: err.code || 'groq_error' }
      }
    }
  }
  const source = swap ? text.split(/\b(?:with|for)\b/)[0] : text
  const target = swap ? text.split(/\b(?:with|for)\b/).at(-1) : text
  const { filters: f, qty, cap, place } = parse(target, intent)
  if (f.diet) state.diet = f.diet
  if (cap !== undefined) state.cap = Math.min(p.budget, cap)
  state.exclude_allergens = [...new Set([...state.exclude_allergens, ...f.exclude_allergens])]
  if (/\b(?:from|at) [a-z ]+ \d+\b(?!\s*min)/.test(text) && !place) {
    const n = Number(text.match(/(?:from|at) [a-z ]+ (\d+)\b/)[1])
    const candidate = places[n - 1]
    if (candidate?.city === p.city) {
      state.followup = { restaurant: candidate.name }
      return ask('I can’t find that restaurant name. Did you mean ' + candidate.name + '?')
    }
    return ask(
      'I can’t find that restaurant in ' + p.city + '. Which local restaurant should I try?',
    )
  }
  f.diet = state.diet
  f.exclude_allergens = state.exclude_allergens
  const budget = state.cap ?? p.budget
  if (
    !change &&
    !remove &&
    !swap &&
    !f.query &&
    !f.cuisine &&
    !place &&
    !cap &&
    /^(?:i am|i'm|i’m|no |without |allergic |avoid |exclude |bina )/.test(text) &&
    !/\b(order|want|need|food|meal|something|lunch|dinner|breakfast|snack|show|find)\b/.test(text)
  ) {
    return ask('I’ll use those preferences in this chat. Which dish or cuisine would you like?')
  }
  const candidates = current.items.filter((d) =>
    source.split(/\s+/).some((w) => w.length >= 3 && d.name.toLowerCase().split(' ').includes(w)),
  )
  const line =
    candidates.length === 1 ? candidates[0] : current.items.length === 1 ? current.items[0] : null
  if (change && !line && qty && !current.items.length) state.followup = { qty }
  if ((change || swap || remove) && !line)
    return ask(
      current.items.length
        ? 'Which dish should I change?'
        : 'Which dish would you like me to start with?',
    )
  if (remove) {
    if (!candidates.length && current.items.length && !/^(remove|delete) (it|that)$/.test(text))
      return ask('Which item in your cart should I remove?')
    const updated = await call('add_to_cart', { dish_id: line.id, action: 'remove' })
    return updated.items.length ? preview() : reply('empty', 'Removed. Your cart is empty.')
  }
  if (current.items.some((d) => !suitable(d, state) && !(swap && line === d)))
    return refuse(
      'A dish in your cart conflicts with those preferences. Remove it before continuing.',
    )
  if (change) {
    const quantity =
      qty ??
      (text.includes('double')
        ? line.quantity * 2
        : text.includes('ek aur')
          ? line.quantity + 1
          : undefined)
    if (!quantity || quantity > 50) return ask('How many portions would you like, from 1 to 50?')
    const total = current.total + (quantity - line.quantity) * line.price
    if (total > budget)
      return refuse(
        'That would cost ' +
          money(total) +
          ', over your ' +
          money(budget) +
          ' limit. Reduce the quantity or update your budget.',
      )
    await call('add_to_cart', { action: 'set', dish_id: line.id, quantity })
    return preview()
  }
  if (/\busual\b|repeat my|last meal|reorder/.test(text) || intent === 'usual') {
    const last = history(u).find((o) => o.status !== 'CANCELLED' && o.city === p.city)
    if (!last) return ask('No previous order in this city yet. Which cuisine do you like?')
    if (current.items.length) return ask('Your cart has items. Would you like to clear it first?')
    if (last.items.length > 1)
      return reply('options', 'Choose a dish from your last order.', {
        choices: last.items
          .filter((d) => suitable(d, state) && d.price <= budget)
          .map((d) => ({ ...d, restaurant: last.restaurant })),
      })
    const d = last.items[0]
    if (!suitable(d, state) || d.price * d.quantity > budget)
      return refuse('Your usual no longer fits your preferences.')
    await call('add_to_cart', { dish_id: d.id, quantity: d.quantity })
    return preview()
  }
  if (swap) {
    if (/less spicy|milder|kam teekha/.test(text)) {
      if (line.spice_level === 0) return refuse('That dish is already at the lowest spice level.')
      f.max_spice = line.spice_level - 1
      delete f.min_spice
      if (target === text) delete f.query
    }
    if (target === text && !f.query && f.max_spice === undefined)
      return ask('What would you like instead?')
  }
  const quantity = qty ?? followup?.qty ?? (swap ? line.quantity : 1)
  if (!quantity || quantity > 50) return ask('How many portions would you like, from 1 to 50?')
  if (!f.query && /\b(pizza|burger|sushi|pasta|momos?|fries|tacos?|sandwich|coffee)\b/.test(text))
    return refuse(
      'I couldn’t find that item on the menu. Would you like to browse the available cuisines?',
    )
  const hasPreference =
    f.query ||
    place ||
    f.cuisine ||
    f.diet ||
    f.max_spice !== undefined ||
    f.min_spice ||
    f.max_eta_minutes ||
    f.min_rating ||
    cap ||
    /surprise|recommend|suggest|breakfast|lunch|dinner|snack/.test(text)
  if (!hasPreference) return ask('What would you prefer — something spicy, mild or sweet?')
  const remaining = budget - current.total + (swap ? line.price * line.quantity : 0)
  if (remaining < quantity)
    return refuse('You’ve reached your budget. Remove an item or update your limit.')
  f.max_price = Math.floor(remaining / quantity)
  if (current.restaurant && (!swap || current.items.length > 1)) {
    if (f.restaurant_id && f.restaurant_id !== current.restaurant.id)
      return refuse('Your cart is from another restaurant. Clear it before switching.')
    f.restaurant_id = current.restaurant.id
  }
  const { restaurants } = await call('search_restaurants', f)
  // Use meal time as a tie-breaker for suggestions, never as a safety filter.
  const preferred = /breakfast/.test(text)
    ? /dosa|idli|upma|paratha/i
    : /snack/.test(text)
      ? /chaat|puri|vada|dabeli|roll/i
      : /dinner|lunch/.test(text)
        ? /rice|biryani|paneer|thali|dal|khichdi|salad|noodles|chole/i
        : null
  const score = (d) => d.rating + (preferred?.test(d.name) ? 1 : 0)
  const choices = unique(
    restaurants
      .flatMap(({ matches, ...r }) => matches.map((d) => ({ ...d, restaurant: r })))
      .filter((d) => suitable(d, state) && (!swap || d.id !== line.id))
      .sort((a, b) => score(b) - score(a) || a.eta_minutes - b.eta_minutes),
  ).slice(0, 4)
  if (!choices.length) {
    const what = f.query || f.cuisine || 'food'
    const restriction = [...new Set([...p.allergens, ...f.exclude_allergens])].join(', ')
    const note = restriction
      ? ' I excluded dishes tagged with ' + restriction.replaceAll('_', ' ') + '.'
      : ''
    const limit =
      quantity > 1
        ? ' Your ' + money(budget) + ' limit allows ' + money(f.max_price) + ' per portion.'
        : ''
    return refuse(
      'No matching ' +
        what +
        ' in ' +
        p.city +
        ' within your filters.' +
        note +
        limit +
        ' Would you like to try another dish?',
    )
  }
  if (
    !swap &&
    /\b(show|browse|options|find|list|suggest|recommend|recommendations|menu|explore|ideas|picks)\b/.test(
      text,
    )
  ) {
    state.followup = {
      choices: choices.map((d) => ({ restaurant_id: d.restaurant_id, dish_id: d.id })),
    }
    return reply('options', 'Here are some picks that fit your preferences.', { choices })
  }
  const best = choices[0]
  await call('add_to_cart', {
    dish_id: best.id,
    quantity,
    replace_dish_id: swap ? line.id : undefined,
  })
  return preview()
}
export async function chat(req, res) {
  const { uid, token } = req
  const key = hash(token)
  if (active.has(uid)) throw new Problem('Please wait for the previous request.', 409)
  active.add(uid)
  let client
  const write = (event) => res.write(JSON.stringify(event) + '\n')
  try {
    const state = chats.get(key) ?? { exclude_allergens: [] }
    // A page reload or lost stream can leave a server preview that the customer cannot see.
    if (req.body.previewVisible === false) delete state.pending
    state.updated = Date.now()
    chats.set(key, state)
    res.set({
      'Content-Type': 'application/x-ndjson',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    })
    res.flushHeaders()
    client = await connect('http://127.0.0.1:' + req.socket.localPort, token)
    const call = async (name, args = {}) => {
      const start = performance.now()
      write({ type: 'tool', name, args: name === 'place_order' ? {} : args })
      const result = await client.callTool({ name, arguments: args })
      write({
        type: 'result',
        name,
        ok: !result.isError,
        ms: Math.round(performance.now() - start),
      })
      if (result.isError) throw new Problem(result.content[0].text)
      return result.structuredContent
    }
    const rawText = req.body.message.trim()
    const text = rawText.toLowerCase().replace(/[.!?]+$/, '')
    const result = await decide(user(uid), text, state, call, req.body.selection, rawText)
    if (!result.engine) result.engine = 'nlpjs'
    for (const chunk of result.text.match(/(?:\S+\s*){1,3}/g) ?? []) {
      write({ type: 'delta', text: chunk })
      await new Promise((resolve) => setTimeout(resolve, 12))
    }
    write({ type: 'done', ...result })
  } catch (err) {
    if (!(err instanceof Problem)) console.error(err)
    write({
      type: 'done',
      ...reply(
        err instanceof Problem ? 'refuse' : 'error',
        err instanceof Problem
          ? err.message
          : 'I couldn’t reach the ordering tools. Please try again.',
      ),
    })
  } finally {
    res.end()
    active.delete(uid)
    await client?.close()
  }
}
export function forget(token) {
  chats.delete(hash(token))
}
export function expireChats() {
  for (const [key, state] of chats) if (Date.now() - state.updated > 86400000) chats.delete(key)
}
