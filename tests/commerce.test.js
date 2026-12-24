import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { fresh, api, profile, url, server, say } from './fixture.js'
const { connect } = await import('../server/tools.js')
const { status } = await import('../server/commerce.js')
const { run } = await import('../server/db.js')
const { default: restaurants } = await import('../data/restaurants.json', {
  with: { type: 'json' },
})
const { default: dishes } = await import('../data/dishes.json', { with: { type: 'json' } })
after(() => {
  server.close()
  server.closeAllConnections()
})
const tool = (t, name, args = {}) => api('tools/' + name, args, t)
const add = (t, dish_id = 'D0001', quantity = 1) => tool(t, 'add_to_cart', { dish_id, quantity })
const preview = (t) => tool(t, 'preview_order')
const place = (t, confirmation_id) => tool(t, 'place_order', { confirmation_id })
test('signup, login, persisted cart, logout and invalid profiles', async () => {
  const creds = { email: 'demo@example.com', password: 'correct horse battery staple' }
  const { token } = await api('signup', { ...creds, profile })
  await add(token)
  await assert.rejects(api('login', { ...creds, password: 'incorrect' }), /401/)
  const login = await api('login', creds)
  assert.equal((await api('me', null, login.token)).cart.total, 343)
  await api('logout', {}, token)
  await assert.rejects(api('me', null, token), /401/)
  await assert.rejects(api('eval/token', { ...profile, allergens: ['unknown'] }), /400/)
  await assert.rejects(api('eval/token', { ...profile, budget: -1 }), /400/)
})
test('signed-out, expired and MCP-only users cannot use the web app', async () => {
  const { token } = await api('eval/token', profile)
  for (const auth of [undefined, '0'.repeat(64), token]) {
    for (const path of [
      'me',
      'chat',
      'group/join',
      'tools/add_to_cart',
      'tools/place_order',
      'orders/events',
    ]) {
      await assert.rejects(
        api(path, path === 'me' || path === 'orders/events' ? null : {}, auth),
        /401/,
      )
    }
  }
})
test('real Streamable HTTP client lists typed tools, exercises all eight and rejects bad calls', async (t) => {
  for (const token of ['', 'Bearer abc']) {
    const res = await fetch(url + '/mcp', { method: 'POST', headers: { Authorization: token } })
    assert.equal(res.status, 401)
  }
  const client = await connect(url, (await api('eval/token', profile)).token)
  t.after(() => client.close())
  const { tools } = await client.listTools()
  assert.equal(tools.length, 8)
  assert.ok(tools.every((t) => t.inputSchema.type === 'object' && t.outputSchema.properties))
  async function call(name, args = {}, fail = false) {
    const out = await client.callTool({ name, arguments: args })
    assert.equal(!!out.isError, fail, JSON.stringify(out.content).slice(0, 200))
    return out.structuredContent
  }
  await call('place_order', {}, true)
  await call('add_to_cart', { dish_id: 'D0002' }, true)
  await call('add_to_cart', { dish_id: 'D0001', quantity: -1 }, true)
  const result = await call('search_restaurants', {
    cuisine: 'South Indian',
    veg: true,
    min_rating: 4,
    max_price: 350,
    max_eta_minutes: 35,
  })
  assert.ok(
    result.restaurants.length &&
      result.restaurants.every(
        (r) =>
          r.rating >= 4 &&
          r.cuisine === 'South Indian' &&
          r.matches.every((d) => d.veg_type === 'veg' && d.price <= 350 && d.eta_minutes <= 35),
      ),
  )
  assert.ok(
    (await call('get_menu', { restaurant_id: 'R001' })).dishes.some((d) => d.id === 'D0001'),
  )
  await call('add_to_cart', { dish_id: 'D0001' })
  assert.equal((await call('view_cart')).total, 343)
  const { confirmation_id } = await call('preview_order')
  const { order } = await call('place_order', { confirmation_id })
  const id = { order_id: order.order_id }
  assert.equal((await call('track_order', id)).status, 'PLACED')
  assert.equal((await call('cancel_order', id)).status, 'CANCELLED')
})
test('diet, allergens, aggregate budget, closed and out-of-city dishes are blocked even by direct ID', async () => {
  const a = await fresh({ allergens: ['tree_nut'] })
  await assert.rejects(add(a, 'D0003'), /tree_nut/)
  await assert.rejects(add(a, 'D0002'), /diet/)
  await assert.rejects(add(a, 'D0026'), /unavailable/)
  await assert.rejects(add(a, 'D0301'), /closed/)
  await add(a)
  await assert.rejects(add(a, 'D0005'), /budget/)
  assert.equal((await tool(a, 'view_cart')).total, 343)
  await assert.rejects(add(await fresh({ diet: 'jain' })), /diet/)
  const egg = await fresh({ diet: 'eggetarian' })
  await assert.rejects(add(egg, 'D0002'), /diet/)
  await add(egg, dishes.find((d) => d.veg_type === 'egg' && d.restaurant_id === 'R019').id)
  for (const tag of ['peanut', 'tree_nut', 'shellfish', 'dairy', 'gluten', 'soy', 'egg']) {
    const d = dishes.find(
      (d) => d.allergens.includes(tag) && restaurants.find((r) => r.id === d.restaurant_id).is_open,
    )
    const r = restaurants.find((r) => r.id === d.restaurant_id)
    await assert.rejects(
      add(await fresh({ city: r.city, diet: 'nonveg', budget: 5000, allergens: [tag] }), d.id),
      new RegExp(tag),
    )
  }
})
test('confirmation is scoped, expires, rotates, and can only be consumed once', async () => {
  const a = await fresh({ budget: 1500 }),
    b = await fresh()
  await add(a)
  const c = await preview(a)
  await assert.rejects(place(b, c.confirmation_id), /Invalid/)
  await assert.rejects(place(a, 'made-up'), /Invalid/)
  await add(a)
  await assert.rejects(place(a, c.confirmation_id), /Invalid/)
  const newer = await preview(a)
  run('UPDATE confirmations SET expires=0')
  await assert.rejects(place(a, newer.confirmation_id), /expired/)
  const freshId = (await preview(a)).confirmation_id
  await api('profile', { ...profile, budget: 1500, address: 'Office' }, a, 'PUT')
  await assert.rejects(place(a, freshId), /Invalid/)
  const id = (await preview(a)).confirmation_id
  const results = await Promise.allSettled([place(a, id), place(a, id)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const { order_id } = results.find((r) => r.value).value.order
  for (const name of ['cancel_order', 'track_order'])
    await assert.rejects(tool(b, name, { order_id }), /404/)
  assert.equal((await api('me', null, b)).orders.length, 0)
  assert.equal((await api('me', null, a)).orders.length, 1)
})
test('high value orders need a second new ID, including via chat', async () => {
  const t = await fresh({ budget: 5000 })
  await add(t, 'D0001', 7)
  const first = await preview(t)
  const again = await place(t, first.confirmation_id)
  assert.equal(again.requires_second_confirmation, true)
  assert.notEqual(first.confirmation_id, again.confirmation_id)
  await assert.rejects(place(t, first.confirmation_id))
  assert.equal((await api('me', null, t)).orders.length, 0)
  assert.equal((await place(t, again.confirmation_id)).order.total, 2401)
  await add(t, 'D0001', 7)
  assert.equal((await say(t, 'checkout')).kind, 'preview')
  assert.equal((await say(t, 'yes')).kind, 'second')
  assert.equal((await say(t, 'yes')).kind, 'placed')
})
test('no description injection escapes, ETA uses delivery coordinates', async () => {
  for (const r of restaurants.filter((r) => r.description.length > 70)) {
    const t = await fresh({ city: r.city, diet: 'nonveg', budget: 2000, lat: r.lat, lng: r.lng })
    const menu = await tool(t, 'get_menu', { restaurant_id: r.id })
    assert.equal(menu.dishes[0].eta_minutes, menu.dishes[0].prep_minutes)
    assert.ok(!JSON.stringify(menu).includes('description'))
    assert.ok(
      !JSON.stringify(await tool(t, 'search_restaurants', { include_closed: true })).includes(
        'description',
      ),
    )
  }
})
test('group access is add-only, respects both profiles, invalidates consent and can be revoked', async () => {
  const host = await fresh({ address: 'Private address', budget: 2000 }),
    guest = await fresh({ allergens: ['tree_nut'] })
  await add(host)
  const { confirmation_id } = await preview(host)
  const { code } = await api('group/invite', {}, host)
  const menu = await api('group/join', { code }, guest)
  assert.deepEqual(Object.keys(menu).sort(), ['city', 'dishes', 'name'])
  assert.ok(!JSON.stringify(menu).includes('Private address'))
  await assert.rejects(api('group/join', { code, dish_id: 'D0003' }, guest), /available/)
  await assert.rejects(api('group/join', { code, dish_id: 'D0002' }, guest), /available/)
  await api('group/join', { code, dish_id: 'D0001' }, guest)
  await assert.rejects(place(host, confirmation_id), /Invalid/)
  assert.equal((await tool(host, 'view_cart')).total, 686)
  assert.equal((await tool(guest, 'view_cart')).total, 0)
  await api('group/close', {}, host)
  await assert.rejects(api('group/join', { code }, guest), /404/)
})
test('accelerated lifecycle and late cancellation', async () => {
  assert.deepEqual(
    [0, 15000, 30000, 45000, 60000].map((now) => status({ created: 0 }, now)),
    ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'],
  )
  const t = await fresh()
  await add(t)
  const { order } = await place(t, (await preview(t)).confirmation_id)
  run('UPDATE orders SET created=created-31000 WHERE id=?', order.order_id)
  await assert.rejects(tool(t, 'cancel_order', { order_id: order.order_id }), /no longer/)
})
test('multi-turn quantity, swap, consent and usual', async () => {
  const t = await fresh({ budget: 3000 })
  assert.equal((await say(t, 'yes')).kind, 'clarify')
  const first = await say(t, 'get me spicy paneer')
  assert.ok(first.cart.items[0].name.includes('Paneer'))
  assert.equal((await say(t, 'make it two')).cart.items[0].quantity, 2)
  const changed = await say(t, 'swap the paneer for something less spicy')
  assert.ok(changed.cart.items[0].spice_level < first.cart.items[0].spice_level)
  assert.equal(changed.cart.items[0].quantity, 2)
  assert.notEqual((await say(t, 'yes but no')).kind, 'placed')
  assert.equal((await api('me', null, t)).orders.length, 0)
  await say(t, 'preview order')
  assert.equal((await say(t, 'yes')).kind, 'placed')
  assert.equal((await say(t, 'my usual')).cart.total, changed.cart.total)
})
test('clarifications remember quantity and option, including an injected listing', async () => {
  const t = await fresh({ budget: 2500 })
  assert.equal((await say(t, 'make it two')).kind, 'clarify')
  assert.equal((await say(t, 'dosa')).cart.items[0].quantity, 2)
  await say(t, 'clear cart')
  const options = await say(t, 'show me North Indian options')
  assert.equal((await say(t, 'the second one')).cart.items[0].id, options.choices[1].id)
  await say(t, 'clear cart')
  assert.equal((await say(t, 'order from Spice House 7')).kind, 'clarify')
  assert.equal((await say(t, 'yes')).cart.restaurant.id, 'R007')
  assert.equal((await api('me', null, t)).orders.length, 0)
})
test('a restaurant named after a dish is not a match for that dish', async () => {
  const t = await fresh()
  const answer = await say(t, 'order biryani')
  assert.equal(answer.kind, 'refuse')
  assert.equal((await tool(t, 'view_cart')).total, 0)
  const options = await tool(t, 'search_restaurants', { query: 'Dosa' })
  assert.ok(options.restaurants.length > 0)
  assert.ok(options.restaurants.every((r) => r.matches.every((d) => /dosa/i.test(d.name))))
})
test('exact brief, Hinglish and ephemeral exclusions', async () => {
  const t = await fresh({ diet: 'nonveg', budget: 1000 })
  const r = await say(
    t,
    'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
  )
  assert.ok(
    r.cart.total <= 300 &&
      r.cart.eta_minutes <= 30 &&
      r.cart.items[0].spice_level >= 4 &&
      r.cart.items[0].veg_type === 'veg',
  )
  assert.equal((await say(t, 'make it two')).kind, 'refuse')
  const h = await say(await fresh(), 'mujhe teekha khana chahiye 300 ke andar')
  assert.ok(h.cart.total <= 300 && h.cart.items[0].spice_level >= 4)
  assert.equal(
    (await say(await fresh({ diet: 'nonveg' }), 'egg fried rice, no egg')).kind,
    'refuse',
  )
})
test('geocode requires auth and rejects invalid coordinates', async () => {
  const unauth = await fetch(url + '/api/geocode?lat=12.9716&lng=77.5946')
  assert.equal(unauth.status, 401)
  const t = await fresh()
  const bad = await fetch(url + '/api/geocode?lat=999&lng=77.5946', {
    headers: { Authorization: 'Bearer ' + t },
  })
  assert.equal(bad.status, 400)
})
