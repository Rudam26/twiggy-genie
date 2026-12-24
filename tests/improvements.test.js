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
