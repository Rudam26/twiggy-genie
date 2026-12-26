import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { api, fresh, say, server } from './fixture.js'
after(() => {
  server.close()
  server.closeAllConnections()
})
const account = () => fresh({ diet: 'nonveg', budget: 1000 })
const me = (t) => api('me', null, t)
test('conversational allergies reach chat cards, menus and direct cart buttons', async () => {
  for (const [statement, tags] of [
    ["I'm allergic to peanuts, dairy, and soy", ['peanut', 'dairy', 'soy']],
    ['I have a dairy and peanut allergy', ['peanut', 'dairy']],
    ["I can't have peanuts", ['peanut']],
    ['Peanuts make me sick', ['peanut']],
    ['I do not eat eggs', ['egg']],
    ['I am sensitive to gluten & tree nuts', ['gluten', 'tree_nut']],
  ]) {
    const t = await account()
    await say(t, statement)
    const safe = (d) => d.allergens.every((a) => !tags.includes(a))
    const menus = await api('explore', null, t)
    assert.ok(menus.length && menus.every((r) => r.dishes.every(safe)), statement)
    const result = await say(t, 'show me Chinese options')
    assert.ok((result.choices ?? []).every(safe))
    if (tags.includes('peanut'))
      await assert.rejects(api('tools/add_to_cart', { dish_id: 'D0010' }, t))
  }
})
test('read-only and negative instructions cannot edit a cart', async () => {
  const t = await account()
  for (const msg of [
    'How much is a masala dosa?',
    'Is the masala dosa spicy?',
    'What is in a dosa?',
    'Do not order dosa',
  ]) {
    await say(t, msg)
    assert.equal((await me(t)).cart.total, 0, msg)
  }
  const first = await say(t, 'order a dosa')
  await say(t, "I changed my mind, don't order that dosa")
  assert.equal((await me(t)).cart.total, first.cart.total)
  assert.notEqual((await say(t, 'yes')).kind, 'placed')
})
test('option questions and comparisons retain the displayed list', async () => {
  const t = await account()
  const picks = await say(t, 'show me desserts')
  const r = await say(t, 'which one is cheapest?')
  assert.equal(r.choices[0].price, Math.min(...picks.choices.map((d) => d.price)))
  assert.equal((await me(t)).cart.total, 0)
  assert.match((await say(t, "what's in the second one?")).text, /allergen|listed|contains/i)
  assert.equal((await say(t, 'second please')).cart.items[0].id, picks.choices[1].id)
})
test('per-item prices and quantities, additions and reductions', async () => {
  const t = await account()
  assert.equal((await say(t, 'order 100 dosas')).kind, 'clarify')
  const r = await say(t, 'order two dosas under ₹300 each')
  assert.equal(r.cart.items[0].quantity, 2)
  assert.ok(r.cart.items[0].price <= 300)
  assert.equal((await say(t, 'remove one')).cart.items[0].quantity, 1)
  assert.equal((await say(t, 'add another one')).cart.items[0].quantity, 2)
})
test('two-dish plans commit together and wait for approval', async () => {
  const t = await account()
  const r = await say(t, 'Order two dosas and one idli under 900')
  assert.equal(r.cart.items.length, 2)
  assert.equal(r.cart.items.find((d) => /dosa/i.test(d.name)).quantity, 2)
  assert.ok(r.cart.total <= 900)
  assert.equal((await me(t)).orders.length, 0)
  await say(t, 'clear cart')
  await say(t, 'order a dosa and a pizza under 800')
  assert.equal((await me(t)).cart.total, 0)
})
test('restriction changes and spending language', async () => {
  const t = await account()
  await say(t, 'Please get a dosa. I can only spend 200.')
  assert.ok((await me(t)).cart.total <= 200)
  await api('chat/reset', {}, t)
  const r = await say(t, "I don't want chicken. Order something spicy under 350.")
  assert.ok(r.cart.items.every((d) => !/chicken/i.test(d.name)))
  assert.equal((await say(t, 'make it less than 50')).kind, 'refuse')
})
test('browsing refinements stay read-only and compare across displayed restaurants', async () => {
  const t = await account()
  const picks = await say(t, 'show me desserts')
  const cheaper = await say(t, 'a cheaper one please')
  assert.ok(
    cheaper.choices.length && cheaper.choices.every((d) => d.price < picks.choices[0].price),
  )
  await say(t, 'show me mild dishes')
  const spicy = await say(t, 'no, something spicy instead')
  assert.ok(spicy.choices.every((d) => d.spice_level >= 4 && spicy.why[d.id]))
  const two = await say(t, 'actually make it two')
  assert.equal(two.optionQty, 2)
  assert.equal((await me(t)).cart.total, 0)
  const r = await say(t, 'first')
  assert.equal(r.cart.items[0].quantity, 2)
})
test('negative dishes, unknown meal parts and questions cannot trigger unrelated edits', async () => {
  const t = await account()
  for (const msg of [
    "I don't want dosa",
    'avoid idli',
    'order dosa and a croissant',
    'no masala dosa',
    'do not clear my cart',
    'one dosa and halloumi',
  ]) {
    await say(t, msg)
    assert.equal((await me(t)).cart.total, 0, msg)
  }
  const c = (await say(t, 'order two dosas')).cart
  for (const msg of [
    'remove one pizza',
    'don’t remove dosa',
    'stop ordering dosa',
    'what happens if I remove one?',
    'remove dosa price?',
  ]) {
    await say(t, msg)
    assert.equal((await me(t)).cart.revision, c.revision, msg)
  }
})
test('a failed batch rolls back its first line, revision and previous approval', async () => {
  const t = await account()
  await api('tools/add_to_cart', { dish_id: 'D0001' }, t)
  const before = await api('tools/preview_order', {}, t)
  await assert.rejects(
    api(
      'tools/add_to_cart',
      {
        action: 'batch',
        revision: before.revision,
        lines: [
          { dish_id: 'D0002', quantity: 1 },
          { dish_id: 'D0003', quantity: 4 },
        ],
      },
      t,
    ),
  )
  assert.equal((await me(t)).cart.revision, before.revision)
  assert.equal(
    (await api('tools/place_order', { confirmation_id: before.confirmation_id }, t)).order.total,
    before.total,
  )
})
test('guest limits are cumulative and undo preserves the same restaurant invite and shares', async () => {
  const t = await account(),
    g = await fresh({ diet: 'nonveg', budget: 400 })
  const edit = (args) => api('tools/add_to_cart', args, t)
  await edit({ dish_id: 'D0001' })
  const { code } = await api('group/invite', {}, t)
  const join = (args) => api('group/join', { code, ...args }, g)
  await join({ dish_id: 'D0002' })
  await assert.rejects(join({ dish_id: 'D0002' }))
  await edit({ dish_id: 'D0003' })
  await edit({ action: 'undo' })
  assert.equal((await me(t)).cart.members[0].subtotal, 286)
  await join({ dish_id: 'D0002', remove: true })
  assert.equal((await me(t)).cart.total, 343)
  await assert.rejects(edit({ action: 'undo' }))
})
test('chat filters can be released separately and never override profile rules', async () => {
  const t = await fresh({ allergens: ['peanut'] })
  await say(t, 'avoid soy and dairy')
  const c = await api('chat/release', { key: 'soy' }, t)
  assert.deepEqual(c.rules.exclude_allergens, ['dairy'])
  await api('chat/release', { key: 'peanut' }, t)
  assert.deepEqual((await me(t)).profile.allergens, ['peanut'])
  await assert.rejects(api('tools/add_to_cart', { dish_id: 'D0010' }, t))
})
test('host and guest simultaneous increments survive, and stale absolute edits fail', async () => {
  const t = await account(),
    g = await account()
  const path = 'tools/add_to_cart',
    dish_id = 'D0002'
  const first = await api(path, { dish_id }, t)
  const { code } = await api('group/invite', {}, t)
  await Promise.all([api('group/join', { code, dish_id }, g), api(path, { dish_id }, t)])
  assert.equal((await me(t)).cart.items[0].quantity, 3)
  await assert.rejects(
    api(path, { action: 'set', dish_id, quantity: 2, revision: first.revision }, t),
  )
  assert.equal((await me(t)).cart.items[0].quantity, 3)
})
test('contradictions and questions about a previous meal leave the cart alone', async () => {
  const t = await account()
  assert.equal((await say(t, "My friend wants chicken, but I don't")).kind, 'clarify')
  assert.equal((await me(t)).cart.total, 0)
  const c = await say(t, 'order two dosas, then remove one')
  assert.equal(c.cart.items[0].quantity, 1)
  await say(t, 'yes')
  await say(t, 'what did I eat last time?')
  assert.equal((await me(t)).cart.total, 0)
})
test('combined exclusions persist together and quantity edits respect a new total', async () => {
  const t = await account()
  await say(t, "I can't have peanuts and I can't eat eggs")
  assert.deepEqual((await me(t)).cart.rules.exclude_allergens.sort(), ['egg', 'peanut'])
  await say(t, 'order a dosa')
  const r = await say(t, 'make it two under 800')
  assert.equal(r.cart.items[0].quantity, 2)
  assert.equal(r.cart.budget, 800)
})
