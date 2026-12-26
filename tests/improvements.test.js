import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { api, fresh, say, server } from './fixture.js'
after(() => {
  server.close()
  server.closeAllConnections()
})
test('a mild edit changes spice and keeps quantity and budget', async () => {
  const t = await fresh({ budget: 1000 })
  await say(t, 'order something spicy under 300')
  const mild = await say(t, 'make it mild')
  assert.equal(mild.kind, 'preview')
  assert.ok(mild.cart.items[0].spice_level <= 2 && mild.cart.total <= 300)
})
test('stepper and group additions respect a chat cap and reset releases it', async () => {
  const t = await fresh({ budget: 1000 })
  const r = await say(t, 'order a masala dosa under 300')
  const item = r.cart.items[0]
  const increase = () =>
    api('tools/add_to_cart', { dish_id: item.id, action: 'set', quantity: 2 }, t)
  await assert.rejects(increase(), /300/)
  const { code } = await api('group/invite', {}, t)
  await assert.rejects(api('group/join', { code, dish_id: item.id }, await fresh()))
  assert.equal((await api('me', null, t)).cart.total, item.price)
  await api('chat/reset', {}, t)
  assert.equal((await increase()).total, item.price * 2)
})
test('unavailable requests offer safe alternatives with no cart mutation', async () => {
  const t = await fresh({ city: 'Pune', diet: 'nonveg', allergens: ['peanut'] })
  const r = await say(t, 'chicken biryani for two')
  assert.equal(r.kind, 'refuse')
  assert.ok(
    r.choices.length && r.choices.every((d) => d.price <= 250 && !d.allergens.includes('peanut')),
  )
  assert.equal((await api('me', null, t)).cart.total, 0)
  assert.equal((await say(t, 'first')).cart.items[0].quantity, 2)
})
for (const [phrase, key, dir] of [
  ['cheapest one', 'price', 1],
  ['fastest delivery', 'eta_minutes', 1],
  ['highest rated one', 'rating', -1],
  ['sabse sasta', 'price', 1],
])
  test(phrase, async () => {
    const t = await fresh()
    const r = await say(t, 'show me desserts')
    const next = await say(t, phrase)
    assert.equal(next.cart.items[0][key], r.choices.sort((a, b) => dir * (a[key] - b[key]))[0][key])
  })

test('favourites, complete menus and atomic reorder respect ownership and budget', async () => {
  const a = await fresh({ budget: 1000 }),
    b = await fresh()
  const rows = await api('explore', null, a)
  assert.ok(
    rows.length && rows.every((r) => r.dishes.every((d) => d.veg_type === 'veg') && !r.description),
  )
  await api('favourite', { id: 'D0001' }, a)
  assert.deepEqual((await api('me', null, a)).profile.favourites, ['D0001'])
  assert.ok(!(await api('me', null, b)).profile.favourites)
  await say(a, 'order a masala dosa')
  const r = await say(a, 'yes')
  const req = { order_id: r.order.order_id }
  await assert.rejects(api('reorder', req, b))
  await say(a, 'show me desserts under 100')
  await assert.rejects(api('reorder', req, a))
  assert.equal((await api('me', null, a)).cart.total, 0)
  await api('chat/reset', {}, a)
  assert.equal((await api('reorder', req, a)).total, r.order.total)
  assert.equal((await api('me', null, a)).orders.length, 1)
})
test('concurrent yes requests cannot double-place', async () => {
  const t = await fresh()
  await say(t, 'order a dosa')
  await Promise.allSettled([say(t, 'yes'), say(t, 'yes')])
  assert.equal((await api('me', null, t)).orders.length, 1)
})

test('qualified approval waits for a quantity and then a new approval', async () => {
  const t = await fresh({ budget: 1200 })
  await say(t, 'order a dosa')
  const question = await say(t, 'Yes, but change the quantity first')
  assert.equal(question.kind, 'clarify')
  assert.match(question.text, /portions/)
  const updated = await say(t, 'three')
  assert.equal(updated.kind, 'preview')
  assert.equal(updated.cart.items[0].quantity, 3)
  assert.equal((await api('me', null, t)).orders.length, 0)
  const next = await say(t, 'Cancel that, actually order something else')
  assert.equal(next.kind, 'clarify')
  assert.ok(next.quick.length)
  assert.notEqual((await say(t, 'yes')).kind, 'placed')
})
test('a Hinglish request for two keeps both portions through a comparison and selection', async () => {
  const t = await fresh()
  const picks = await say(t, 'Do logo ke liye kuch suggest karo')
  assert.equal(picks.optionQty, 2)
  assert.ok(picks.choices.every((d) => 2 * d.price <= 500))
  const other = await say(t, 'same restaurant')
  assert.equal(other.optionQty, 2)
  assert.ok(other.choices.every((d) => 2 * d.price <= 500))
  const r = await say(t, 'first')
  assert.equal(r.cart.items[0].quantity, 2)
  assert.equal(r.cart.total, 2 * other.choices[0].price)
})

test('a list of excluded ingredients applies to every card and later cart edits', async () => {
  const t = await fresh({ diet: 'nonveg' })
  const r = await say(t, 'show me the cheapest dish without dairy, nuts or soy')
  assert.equal(r.kind, 'options')
  const blocked = ['dairy', 'tree_nut', 'peanut', 'soy']
  const safe = (d) => !d.allergens.some((a) => blocked.includes(a))
  assert.ok(r.choices.length && r.choices.every(safe))
  const menus = await api('explore', null, t)
  assert.ok(menus.every((r) => r.dishes.every(safe)))
  const prices = menus.filter((r) => r.is_open).flatMap((r) => r.dishes.map((d) => d.price))
  assert.equal(r.choices[0].price, Math.min(...prices))
  await assert.rejects(api('tools/add_to_cart', { dish_id: 'D0003' }, t))
})

test('a guest can only add a dish within both the host and guest limits', async () => {
  const host = await fresh({ budget: 1000 }),
    guest = await fresh()
  await api('tools/add_to_cart', { dish_id: 'D0001' }, host)
  const { code } = await api('group/invite', {}, host)
  await say(guest, 'My budget is 200')
  const group = await api('group/join', { code }, guest)
  assert.ok(group.dishes.every((d) => d.price <= 200))
  await assert.rejects(api('group/join', { code, dish_id: 'D0001' }, guest), /available/)
  assert.equal((await api('me', null, host)).cart.total, 343)
})

test('a missing dish gives real options but never adds a substitute', async () => {
  const t = await fresh()
  const r = await say(t, 'order pizza under 200')
  assert.equal(r.kind, 'refuse')
  assert.ok(r.choices.length && r.choices.every((d) => d.price <= 200))
  assert.equal((await api('me', null, t)).cart.total, 0)
})

test('suggestions use meal history until cleared and always obey current limits', async () => {
  const t = await fresh()
  const ask = 'suggest something for me'
  const original = await say(t, ask)
  const last = original.choices.find(
    (d) => d.restaurant.cuisine !== original.choices[0].restaurant.cuisine,
  )
  assert.ok(last)
  await api('tools/add_to_cart', { dish_id: last.id }, t)
  await say(t, 'review my cart')
  assert.equal((await say(t, 'yes')).kind, 'placed')
  const personal = await say(t, ask)
  assert.equal(personal.choices[0].restaurant.cuisine, last.restaurant.cuisine)
  assert.match(personal.text, /recent orders/i)
  const limited = await say(t, 'suggest something under 150')
  assert.ok(limited.choices.every((d) => d.price <= 150))
  await api('chat/reset', {}, t)
  const { profile } = await api('me', null, t)
  await api('profile', { ...profile, rememberSince: Date.now() }, t, 'PUT')
  const reset = await say(t, ask)
  assert.deepEqual(reset.choices, original.choices)
  assert.doesNotMatch(reset.text, /recent orders/i)
  assert.equal((await api('me', null, t)).orders.length, 1)
})
