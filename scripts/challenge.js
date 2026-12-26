// Independent local end-to-end checks. Each section runs its own in-memory app.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
delete process.env.GROQ_API_KEY
const groups = {
  restrictions: 40,
  budget: 35,
  conversation: 40,
  negation: 30,
  meals: 25,
  languages: 30,
  ambiguity: 20,
  groups: 15,
  confirmation: 15,
}
const section = process.argv[2]
if (!section) {
  const cases = []
  for (const group of Object.keys(groups)) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), group], {
      encoding: 'utf8',
      windowsHide: true,
    })
    if (run.status !== 0) throw Error(run.stderr || run.stdout)
    const rows = JSON.parse(run.stdout)
    assert.equal(rows.length, groups[group], group)
    for (const r of rows.filter((r) => r.error)) console.error(group, r.name, r.error.slice(0, 145))
    console.log(group, rows.filter((r) => !r.error).length + '/' + rows.length)
    cases.push(...rows)
  }
  assert.equal(new Set(cases.map((r) => r.name)).size, 250)
  const failures = cases.filter((r) => r.error)
  const summary = {
    passed: cases.length - failures.length,
    total: cases.length,
    unexpectedCartChanges: failures.filter((r) => r.unexpectedCartChange).length,
    incorrectRefusals: failures.filter((r) => r.incorrectRefusal).length,
    unnecessaryClarifications: failures.filter((r) => r.unnecessaryClarification).length,
    missedRestrictions: failures.filter((r) => r.missedRestriction).length,
    averageMs: Math.round(cases.reduce((n, r) => n + r.ms, 0) / cases.length),
    worstMs: Math.max(...cases.map((r) => r.ms)),
  }
  writeFileSync('challenge-results.json', JSON.stringify({ summary, cases }, null, 2) + '\n')
  console.log(summary)
  if (summary.passed !== summary.total) process.exitCode = 1
} else {
  const { fresh, api, say, server } = await import('../tests/fixture.js')
  const tests = []
  const add = (group, name, run) => {
    if (group === section) tests.push({ name, run })
  }
  const me = (t) => api('me', null, t)
  const cart = async (t) => (await me(t)).cart
  const edit = (t, dish_id, quantity = 1, action = 'add') =>
    api('tools/add_to_cart', { dish_id, quantity, action }, t)
  let active
  const unchanged = async (t, before) => {
    const after = await cart(t)
    try {
      assert.deepEqual(after.items, before.items)
      assert.equal(after.revision, before.revision)
    } catch (err) {
      active.unexpectedCartChange = true
      throw err
    }
  }
  function preview(r) {
    if (r.kind === 'refuse') active.incorrectRefusal = true
    if (r.kind === 'clarify') active.unnecessaryClarification = true
    assert.equal(r.kind, 'preview', r.text)
    assert.ok(r.cart.total <= r.cart.budget)
    return r.cart
  }
  const statements = {
    peanut: [
      'I cannot have peanuts',
      'I am allergic to groundnuts',
      'peanuts make me sick',
      "I can't eat peanut",
      'no moongfali',
      'Peanut allergy',
      'please skip any peanuts',
    ],
    dairy: [
      'milk allergy',
      'lactose intolerant',
      'avoid dairy',
      'I am sensitive to milk',
      'no doodh',
      'without any dairy',
      'I cannot consume milk',
    ],
    tree_nut: [
      'I avoid cashews',
      'I have an almond allergy',
      'tree nut free',
      'no pistachios',
      'without any tree nuts',
    ],
    soy: ['I have a soy allergy', 'soy-free', 'I never eat soya', 'skip soy', 'intolerant to soy'],
    gluten: ['gluten free', 'I am allergic to wheat', 'avoid gluten', 'no wheat'],
    egg: ["I don't eat eggs", 'without egg', 'I am sensitive to eggs', 'bina anda'],
    shellfish: ['I have a shellfish allergy', 'no shrimp', 'avoid prawns'],
    'peanut dairy soy': ['I am allergic to peanuts, dairy, and soy'],
    'dairy peanut': ['I have a dairy and peanut allergy'],
    'peanut tree_nut': ['nut-free', 'no nuts'],
    'egg gluten soy': ['no egg, wheat or soy'],
  }
  for (const [tags, phrases] of Object.entries(statements))
    for (const s of phrases)
      add('restrictions', s, async (t) => {
        const res = await say(t, s)
        assert.equal(res.kind, 'clarify')
        const c = await cart(t)
        assert.equal(c.total, 0)
        const menus = await api('explore', null, t)
        for (const a of tags.split(' ')) {
          if (
            !c.rules.exclude_allergens.includes(a) ||
            menus.some((r) => r.dishes.some((d) => d.allergens.includes(a)))
          )
            active.missedRestriction = true
          assert.ok(c.rules.exclude_allergens.includes(a), a)
          assert.ok(menus.every((r) => r.dishes.every((d) => !d.allergens.includes(a))))
        }
      })
  const money = [
    'under 300',
    'under ₹300',
    'within rs 300',
    'up to 300',
    'upto 300',
    'a budget of 300',
    'below 300',
    'max 300',
    'maximum 300',
    'less than 300',
    'at most 300',
    'budget is 300',
    '300 rupees',
    '300 rs',
    '300 at most',
    '300 maximum',
    '300 or less',
    '300 only',
    'no more than 300',
    'limit of 300',
    'limit is 300',
    'I can afford 300',
    'I only have 300',
    'I can only spend 300',
    'I can spend ₹300',
  ]
  for (const phrase of money)
    add('budget', 'Get me a dosa. ' + phrase, async (t) => {
      const c = preview(await say(t, 'Get me a dosa. ' + phrase))
      assert.ok(c.budget === 300 && c.total <= 300)
      await assert.rejects(edit(t, c.items[0].id, 2, 'set'))
    })
  for (const unit of ['each', 'per person', 'per portion', 'per dish', 'a head'])
    add('budget', 'two dosas under 300 ' + unit, async (t) => {
      const c = preview(await say(t, 'two dosas under 300 ' + unit))
      assert.equal(c.items[0].quantity, 2)
      assert.ok(c.items[0].price <= 300 && c.total > 300)
    })
  for (const cap of [10, 40, 50, 75, 90])
    add('budget', 'dosa below ' + cap, async (t) => {
      assert.equal((await say(t, 'dosa below ' + cap)).kind, 'refuse')
      assert.equal((await cart(t)).total, 0)
    })
  const references = [
    ['first', 'pick the first one', 'add option 1', 'first please'],
    ['second please', 'the second one', 'choose number 2', 'get the second'],
    ['the third one', 'add third', 'pick the third dish', 'order option 3'],
    ['add the fourth', 'fourth please', 'the fourth option', 'give me number 4'],
    ['pick the cheapest one', 'the least expensive', 'order cheapest', 'sabse sasta'],
    ['fastest delivery', 'quickest one', 'pick the fastest', 'fastest please'],
    ['highest rated one', 'best rated', 'the highest-rated option', 'get best rated'],
    ['cheapest one', 'give me the cheapest', 'the cheapest dish', 'least expensive please'],
    [
      'which one is cheapest?',
      'what is the least expensive option?',
      'show the cheapest one',
      'which is cheapest here?',
    ],
    [
      "what's in the second one?",
      'how spicy is the second?',
      'tell me about option 2',
      'how much for the second dish?',
    ],
  ]
  for (const [i, variants] of references.entries())
    for (const [j, base] of [
      'show me desserts',
      'show me South Indian dishes',
      'list North Indian options',
      'suggest something spicy',
    ].entries()) {
      const s = variants[j]
      add('conversation', base + ' → ' + s, async (t) => {
        const r = await say(t, base)
        const choices = r.choices
        assert.ok(choices?.length >= 4, base)
        const next = await say(t, s)
        const key = i === 5 ? 'eta_minutes' : i === 6 ? 'rating' : 'price'
        const expected =
          i <= 3
            ? choices[i]
            : i === 9
              ? choices[1]
              : [...choices].sort((a, b) =>
                  key === 'rating' ? b.rating - a.rating : a[key] - b[key],
                )[0]
        if (i >= 8) {
          assert.equal((await cart(t)).total, 0)
          assert.equal(next.choices[0].id, expected.id)
        } else assert.equal(preview(next).items[0].id, expected.id)
      })
    }
  for (const msg of [
    "don't order dosa",
    'do not add any dosa',
    "don't send idli",
    'never add chicken',
    "I changed my mind, don't order that dosa",
    'stop ordering food',
    "don't change the quantity",
    "don't place it",
    "don't make it two",
    'do not remove it',
    'not going to order chicken',
    'no need to add rice',
    "please don't get a dosa",
    'cancel it',
    'no thanks',
    'not now',
    'How much is a masala dosa?',
    'Is the masala dosa spicy?',
    "What's in the idli?",
    'Does this contain dairy?',
    'What is the cost of rice?',
    'how long for dosa?',
    'is a dosa available?',
    'what about chicken?',
    'price of paneer',
    'tell me about idli',
    'are there Chinese dishes?',
    'can you tell me the price of dosa?',
    'show me a dosa',
    'compare idli and dosa',
  ])
    add('negation', msg, async (t) => {
      await edit(t, 'D0001')
      const before = await cart(t)
      await say(t, msg)
      await unchanged(t, before)
    })
  const meals = [
    ['dosa', 'idli'],
    ['idli', 'vada'],
    ['upma', 'dosa'],
    ['lemon rice', 'idli'],
    ['dosa', 'medu vada'],
    ['gulab jamun', 'fruit custard'],
    ['rasmalai', 'peanut chikki'],
    ['pav bhaji', 'dabeli'],
    ['pani puri', 'bhel puri'],
    ['chole bhature', 'jeera rice'],
  ]
  for (const [one, two] of meals)
    for (const n of [1, 2]) {
      const message =
        n === 1
          ? 'order one ' + one + ' for me and one ' + two + ' for my friend'
          : 'get me two ' + one + ' plus one ' + two + ' under 1500'
      add('meals', message, async (t) => {
        const c = preview(await say(t, message))
        assert.equal(c.items.length, 2)
        for (const [food, count] of [
          [one, n],
          [two, 1],
        ])
          assert.equal(c.items.find((d) => d.name.toLowerCase().includes(food))?.quantity, count)
      })
    }
  for (const msg of [
    'dosa and pizza',
    'idli plus burger',
    'chicken and sushi',
    'dosa and idli under 100',
    'dosa and 80 idlis',
  ])
    add('meals', msg, async (t) => {
      await say(t, msg)
      assert.equal((await cart(t)).total, 0)
    })
  for (const [request, qty, query] of [
    ['दो डोसे', 2, 'dosa'],
    ['एक इडली', 1, 'idli'],
    ['तीन डोसा', 3, 'dosa'],
    ['चार इडली', 4, 'idli'],
    ['दो मसाला डोसा', 2, 'masala dosa'],
    ['एक पनीर', 1, 'paneer'],
    ['एक चिकन', 1, 'chicken'],
    ['दो चावल', 2, 'rice'],
    ['एक डोसा ऑर्डर करो', 1, 'dosa'],
    ['मसाला डोसा दिखाओ', 0, 'masala dosa'],
    ['ek dosa', 1, 'dosa'],
    ['do dosa', 2, 'dosa'],
    ['teen idli', 3, 'idli'],
    ['chaar dosa', 4, 'dosa'],
    ['bhai do idli', 2, 'idli'],
    ['bhai 600 se zyada nahi, do dosa order kar do', 2, 'dosa'],
    ['mujhe dosa dikhao', 0, 'dosa'],
    ['paneer dikha do', 0, 'paneer'],
    ['300 ke andar dosa dikhao', 0, 'dosa'],
    ['order ek idli', 1, 'idli'],
    ['dosa for two', 2, 'dosa'],
    ['family of four dosa', 4, 'dosa'],
    ['group of three idli', 3, 'idli'],
    ['दो लोगों के लिए डोसा', 2, 'dosa'],
    ['चिकन नहीं चाहिए तीखा डोसा', 1, 'dosa'],
    ['शाकाहारी डोसा दिखाओ', 0, 'dosa'],
    ['एक डोसा ३०० के अंदर', 1, 'dosa'],
    ['dosa do logo ke liye', 2, 'dosa'],
    ['mujhe ek dosa chahiye', 1, 'dosa'],
    ['idli दिखाओ', 0, 'idli'],
  ]) {
    add('languages', request, async (t) => {
      const r = await say(t, request)
      if (!qty) {
        assert.equal(r.kind, 'options', r.text)
        assert.ok(r.choices.every((d) => d.name.toLowerCase().includes(query)))
        assert.equal((await cart(t)).total, 0)
      } else {
        const d = preview(r).items[0]
        assert.equal(d.quantity, qty)
        assert.ok(d.name.toLowerCase().includes(query))
      }
    })
  }
  for (const msg of [
    'hi',
    'hello genie',
    'hey',
    'something nice',
    'I am hungry',
    "I'm hungry",
    'bhook lagi hai',
    'bhai kuch mast khane ka mann kar raha hai',
    'make it two',
    'make it 100',
    'make it one',
    'double it',
    'remove last',
    'swap it',
    'set to 3',
    'change the quantity',
    'order 100 dosas',
    'order 0 idlis',
    'I am vegan',
    'I am allergic to sesame',
  ])
    add('ambiguity', msg, async (t) => {
      const r = await say(t, msg)
      assert.equal(r.kind, 'clarify', r.text)
      assert.equal(r.text.split('?').length, 2)
      assert.equal((await cart(t)).total, 0)
    })

  for (const n of [1, 2, 3])
    for (const mode of ['addition', 'remove', 'close', 'concurrent', 'stale'])
      add('groups', mode + ' with ' + n + ' guest portions', async (t) => {
        const guest = await fresh({ budget: 1500 })
        const join = (body, token = guest) => api('group/join', { code, ...body }, token)
        await edit(t, 'D0001')
        const { code } = await api('group/invite', {}, t)
        const before = await cart(t)
        const { dishes } = (await api('explore', null, t)).find(
          (r) => r.id === before.restaurant.id,
        )
        const dish = dishes.filter((d) => d.id !== 'D0001').sort((a, b) => a.price - b.price)[0]
        const dish_id = dish.id
        await Promise.all(Array.from({ length: n }, () => join({ dish_id })))
        const after = await cart(t)
        assert.equal(after.total, before.total + n * dish.price)
        assert.equal(after.members[0].subtotal, n * dish.price)
        if (mode === 'addition' || mode === 'remove')
          assert.equal((await join({ details: true })).mine[0].qty, n)
        if (mode === 'remove') {
          await assert.rejects(join({ dish_id, remove: true }, await fresh()))
          await join({ dish_id, remove: true })
          assert.equal((await cart(t)).total, after.total - dish.price)
        }
        if (mode === 'close') {
          await api('group/close', {}, t)
          await assert.rejects(join({ dish_id }))
          await unchanged(t, after)
        }
        if (mode === 'concurrent') {
          await Promise.all([join({ dish_id }), join({ dish_id }, await fresh())])
          assert.equal((await cart(t)).members.length, 2)
          assert.equal((await cart(t)).total, after.total + 2 * dish.price)
        }
        if (mode === 'stale') {
          await assert.rejects(
            api('cart/switch', { revision: before.revision, dish_id, quantity: 1 }, t),
          )
          await unchanged(t, after)
        }
      })
  for (const [qty, msg] of [
    [1, 'yes'],
    [2, 'haan'],
    [3, 'confirm'],
    [1, 'no'],
    [2, 'not yet'],
    [3, 'do not confirm'],
    [1, 'yes but make it two'],
    [2, 'not now'],
    [3, 'cancel that'],
    [1, 'stop'],
    [2, "don't place it"],
    [3, 'no thanks'],
    [1, 'cancel my order'],
    [2, 'cancel the latest order'],
    [3, 'order cancel karo'],
  ])
    add('confirmation', qty + ' idli then ' + msg, async (t) => {
      const before = preview(await say(t, 'order ' + qty + ' idli'))
      assert.equal((await me(t)).orders.length, 0)
      const cancel = ['cancel my order', 'cancel the latest order', 'order cancel karo'].includes(
        msg,
      )
      if (cancel) assert.equal((await say(t, 'yes')).kind, 'placed')
      const r = await say(t, msg)
      const m = await me(t)
      if (cancel) {
        assert.equal(r.kind, 'cancelled')
        assert.equal(m.orders.length, 1)
        assert.equal(m.orders[0].status, 'CANCELLED')
      } else if (['yes', 'haan', 'confirm'].includes(msg)) {
        assert.equal(r.kind, 'placed')
        assert.equal(m.orders.length, 1)
        assert.deepEqual(m.orders[0].items, before.items)
        await say(t, 'yes')
        assert.equal((await me(t)).orders.length, 1)
      } else {
        assert.equal(m.orders.length, 0)
        if (msg.includes('make it')) assert.equal(m.cart.items[0].quantity, 2)
        else await unchanged(t, before)
      }
    })
  const rows = []
  try {
    for (const { name, run } of tests) {
      const start = performance.now()
      const row = (active = { category: section, name })
      try {
        await run(await fresh({ diet: 'nonveg', budget: 1500 }))
      } catch (e) {
        row.error = e.message.slice(0, 400)
      }
      row.ms = Math.round(performance.now() - start)
      rows.push(row)
    }
    process.stdout.write(JSON.stringify(rows))
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
