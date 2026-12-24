// Five conversation patterns across every supported city and diet.
import assert from 'node:assert/strict'
delete process.env.GROQ_API_KEY
const { api, fresh, say, server } = await import('../tests/fixture.js')
const { centers } = await import('../server/db.js')
const patterns = [
  ['show me spicy options under 350', 'cheapest one', 'peanut', 350, (d) => d.spice_level >= 4],
  ['show me mild options under 400', 'fastest delivery', 'egg', 400, (d) => d.spice_level <= 2],
  ['show me food in 30 minutes', 'highest rated one', 'dairy', 500, (d) => d.eta_minutes <= 30],
  ['300 ke andar kuch teekha dikhao', 'sabse sasta', 'tree_nut', 300, (d) => d.spice_level >= 4],
  [
    'show me options without soy under 450',
    'the first one',
    'gluten',
    450,
    (d) => !d.allergens.includes('soy'),
  ],
]
let runs = 0,
  selections = 0,
  declined = 0
try {
  for (const city of Object.keys(centers))
    for (const diet of ['veg', 'nonveg', 'jain', 'eggetarian']) {
      for (const [query, follow, blocked, cap, match] of patterns) {
        // At most four chat turns per scenario, within the normal 180 turns/minute limit.
        const started = Date.now()
        const t = await fresh({ city, diet, allergens: [blocked] })
        const result = await say(t, query)
        assert.equal((await api('me', null, t)).cart.total, 0)
        const eligible = (d) =>
          match(d) &&
          !d.allergens.includes(blocked) &&
          d.price <= cap &&
          (diet === 'nonveg' ||
            d.veg_type === 'veg' ||
            (diet === 'eggetarian' && d.veg_type === 'egg')) &&
          (diet !== 'jain' || d.jain_friendly)
        if (result.kind === 'refuse') {
          const all = await api('explore', null, t)
          assert.ok(
            !all.some((r) => r.is_open && r.dishes.some(eligible)),
            city + ' ' + diet + ' ' + query,
          )
          declined++
        } else {
          assert.equal(result.kind, 'options', city + ' ' + diet + ' ' + query)
          assert.ok(result.choices.length && result.choices.every(eligible))
          const r = await say(t, follow)
          assert.equal(r.kind, 'preview')
          assert.equal(r.cart.city, city)
          assert.ok(r.cart.items.every(eligible) && r.cart.total <= cap)
          const key = follow.includes('fastest')
            ? 'eta_minutes'
            : follow.includes('rated')
              ? 'rating'
              : 'price'
          const expected = follow.includes('first')
            ? result.choices[0]
            : result.choices.sort((a, b) => (key === 'rating' ? -1 : 1) * (a[key] - b[key]))[0]
          assert.equal(r.cart.items[0].id, expected.id)
          await say(t, 'no')
          assert.notEqual((await say(t, 'yes')).kind, 'placed')
          selections++
        }
        assert.equal((await api('me', null, t)).orders.length, 0)
        runs++
        if (runs % 20 === 0) console.log(city, runs)
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(0, 1400 - (Date.now() - started))),
        )
      }
    }
  console.log({ runs, selections, declined })
} finally {
  server.close()
  server.closeAllConnections()
}
