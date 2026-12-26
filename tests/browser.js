import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { server, url } from './fixture.js'
const { run } = await import('../server/db.js')
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome' })
const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
page.setDefaultTimeout(5000)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const visible = (text) => page.getByText(text, { exact: true }).last().waitFor()
const send = async (message) => {
  await page.getByLabel('Message Genie').fill(message)
  await click('Send message')
  await page.locator('.loading').last().waitFor({ state: 'hidden' })
}
const shot = (name) => page.screenshot({ path: '.local/' + name + '.png' })
mkdirSync('.local', { recursive: true })
try {
  const guestRequests = []
  page.on('request', (req) => {
    if (req.url().endsWith('/api/eval/token')) guestRequests.push(req.url())
  })
  await page.goto(url)
  await button('Create account').waitFor()
  assert.equal(await page.locator('.composer, .cart, .orders').count(), 0)
  assert.deepEqual(guestRequests, [])
  await page.evaluate(() => document.fonts.ready)
  await shot('home')
  await click('Sign in')
  await click('New here? Create an account')
  await page.getByLabel('Email').fill('ui@example.com')
  await page.getByLabel('Password').fill('ui-test-password')
  await click('Show password')
  assert.equal(await page.getByLabel('Password').getAttribute('type'), 'text')
  await click('Hide password')
  await page.getByLabel('Display name').fill('Tester')
  await page.getByLabel('Budget (₹)').fill('3000')
  await page.getByLabel('Delivery address').fill('My original address')
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (_, fail) => fail({ code: 1 }) },
    })
  })
  await click('Use GPS')
  await page.getByText(/GPS unavailable/).waitFor()
  assert.ok(await button('Use this location').isDisabled())
  await click('Back')
  await page.evaluate(() => delete navigator.geolocation)
  await page.context().grantPermissions(['geolocation'], { origin: url })
  await page.context().setGeolocation({ latitude: 12.9716, longitude: 77.5946 })
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.route(/tile\.openstreetmap\.org\//, (route) =>
    route.fulfill({ contentType: 'image/png', body: pixel }),
  )
  await page.route('https://nominatim.openstreetmap.org/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        address: {
          road: 'MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          postcode: '560001',
        },
      }),
    }),
  )
  await click('Use GPS')
  await page.getByLabel('Delivery location map').waitFor()
  await click('Back')
  await visible('ETA from city centre')
  assert.equal(await page.getByLabel('Delivery address').inputValue(), 'My original address')
  assert.equal(await page.getByLabel('Password').inputValue(), 'ui-test-password')
  await click('Use GPS')
  await page.locator('.map-picker .primary:enabled').waitFor()
  await click('Use this location')
  assert.equal(
    await page.getByLabel('Delivery address').inputValue(),
    'MG Road, Bengaluru, Karnataka, 560001',
  )
  await page.setViewportSize({ width: 360, height: 680 })
  await page.route(/nominatim\.openstreetmap|bigdatacloud|api\/geocode/, (r) => r.abort())
  await click('Pick on map')
  await page.getByLabel('Delivery location map').click({ position: { x: 95, y: 95 } })
  await page.getByText(/Enter the address/).waitFor()
  assert.ok(await button('Use this location').isDisabled())
  await page.getByLabel('Address at pin').fill('42 MG Road')
  await shot('map')
  await click('Use this location')
  assert.equal(await page.getByLabel('Delivery address').inputValue(), '42 MG Road')
  await page.getByLabel('Delivery address').fill('Flat 1, 42 MG Road')
  await click('Save as Home')
  await visible('Using your map pin')
  await page.setViewportSize({ width: 1366, height: 850 })
  await click('Peanut')
  await page.locator('form .primary').click()
  await button('My profile').waitFor()
  await page.reload()
  await visible('Peanut')
  await click('My profile')
  await visible('Using your map pin')
  await click('Close')
  await shot('signed-in')
  await page.route('**/api/weather', (r) =>
    r.fulfill({ contentType: 'application/json', body: 'null' }),
  )
  await page.route('https://api.open-meteo.com/**', (r) => {
    const url = new URL(r.request().url())
    assert.equal(url.searchParams.get('latitude'), '12.9716')
    assert.equal(url.searchParams.get('longitude'), '77.5946')
    return r.fulfill({ json: { current: { temperature_2m: 18, precipitation: 1 } } })
  })
  await click('Explore')
  await page.getByText(/Rain · Try/).waitFor()
  await page.getByLabel('Sort by').selectOption('distance')
  await page.getByLabel('Filter diet').selectOption('jain')
  await page.getByLabel('Filter diet').selectOption('')
  await page.getByLabel('Search menus').fill('dosa')
  await page.locator('.restaurant-pick').first().waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('explore')
  await page.locator('.restaurant-pick').first().click()
  await page.locator('.listing .heart').first().click()
  await page.locator('.listing .heart[aria-pressed=true]').waitFor()
  await shot('menu')
  await click('Close')
  await click('Explore')
  await click('Saved')
  await page.locator('.restaurant-pick').first().click()
  assert.equal(await page.locator('.listing .add-dish').count(), 1)
  await page.locator('.add-dish').first().click()
  await visible('Order preview')
  await send('clear cart')
  await page.setViewportSize({ width: 1366, height: 850 })
  await click('Voice language')
  assert.equal(await button('Voice language').textContent(), 'हिं')
  await click('Voice language')
  let finishReset
  const resetReady = new Promise((resolve) => {
    finishReset = resolve
  })
  await page.route(
    '**/api/chat/reset',
    async (route) => {
      await resetReady
      await route.continue()
    },
    { times: 1 },
  )
  await click('New chat')
  await page.getByLabel('Message Genie').fill('hey')
  assert.ok(await button('Send message').isDisabled())
  finishReset()
  await click('Send message')
  await page.locator('.reply').waitFor()
  await visible('hey')
  await click('New chat')
  await click('South Indian')
  await page.locator('.choice').first().waitFor()
  await page.getByText('Compare dishes').click()
  await page.locator('.comparison table').waitFor()
  await page.getByText('Compare dishes').click()
  await shot('options')
  await page.locator('.choice button').first().click()
  await visible('Order preview')
  await page.reload()
  await visible('Review order')
  await send('yes')
  await page.getByText(/fresh preview first/).waitFor()
  await visible('Review order')
  await send('make it two')
  await page.locator('.turn:last-child .preview').waitFor()
  assert.equal(await page.locator('.stepper').innerText(), '2')
  await shot('cart')
  await click('Share')
  await click('Create a new link')
  const link = await page.getByLabel('Invite link').inputValue()
  await click('Close')
  const guest = await browser.newPage()
  await guest.goto(link)
  await guest.getByRole('button', { name: 'Create account', exact: true }).click()
  await guest.getByLabel('Email').fill('friend@example.com')
  await guest.getByLabel('Password').fill('friend-password')
  await guest.getByLabel('Delivery address').fill('Friend Street')
  await guest.locator('form .primary').click()
  await guest.locator('.dialog .choice button').first().click({ timeout: 5000 })
  await guest.getByRole('status').waitFor({ timeout: 5000 })
  await guest.getByText(/Your share/).waitFor()
  await page
    .getByText(/Group split/)
    .first()
    .waitFor()
  await guest.getByRole('button', { name: 'Remove one' }).click()
  await guest.getByText(/Removed one portion/).waitFor()
  await guest.locator('.dialog .choice button').first().click()
  await guest.getByText(/Your share/).waitFor()
  await visible('Review order')
  await guest.close()
  await page.locator('.stepper button').first().click()
  await visible('Review order')
  await click('Review order')
  await page.locator('.turn:last-child .preview .primary').click()
  await visible('Placed')
  await click('Track delivery')
  await page.getByLabel('Simulated delivery route').waitFor()
  await shot('tracking')
  await click('Close')
  await click('Close')
  await click('New chat')
  await button('My usual').waitFor()
  await click('Picks for me')
  await page.getByText(/used your recent orders/).waitFor()
  await page.locator('.choice').first().waitFor()
  await click('New chat')
  await click('Edit')
  await page.getByRole('combobox', { name: 'City' }).selectOption('Mumbai')
  await page.getByLabel('Delivery address').fill('Demo Mumbai street')
  await click('Save preferences')
  await button('Mumbai').waitFor()
  assert.equal(
    await button('My usual').count(),
    0,
    'Orders in Bengaluru should not enable My usual in Mumbai',
  )
  await button('Surprise me').waitFor()
  await click('Edit')
  await page.getByRole('combobox', { name: 'City' }).selectOption('Bengaluru')
  await click('Home · Bengaluru')
  assert.equal(await page.getByLabel('Delivery address').inputValue(), 'Flat 1, 42 MG Road')
  await page.getByLabel('Delivery address').fill('42 MG Road')
  await click('Remove pin')
  await click('Save preferences')
  await button('My usual').waitFor()
  await click('Orders')
  run('UPDATE orders SET created=created-15000')
  await visible('Accepted')
  await shot('order')
  await click('Cancel order')
  await visible('Cancelled')
  await page.locator('.dialog').getByText('Reorder').click()
  await visible('Order preview')
  await send('clear cart')
  await click('New chat')
  await button('Surprise me').waitFor()
  await click('New chat')
  await click('Toggle spoken replies')
  assert.equal(await button('Toggle spoken replies').getAttribute('aria-pressed'), 'true')
  await click('Toggle spoken replies')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  await click('Spicy under ₹300')
  await visible('Order preview')
  // Keep the preview open through a full SSE refresh. An unchanged cart must retain approval controls.
  await page.waitForTimeout(1250)
  await shot('mobile-order')
  await click('Your cart')
  await page.locator('.dialog .stepper').waitFor()
  await click('Close')
  await click('Not now')
  await page.getByText(/Nothing placed/).waitFor()
  await page.locator('.send .loading').waitFor({ state: 'hidden' })
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await page.locator('.rule-chips button').first().click()
  await page.locator('.rule-chips').waitFor({ state: 'hidden' })
  await click('Your cart')
  await page.locator('.dialog').getByRole('button', { name: 'Undo' }).click()
  await visible('Last change undone. Your cart is empty.')
  await send('order a dosa')
  await click('Explore')
  await page.getByLabel('Search menus').fill('desserts')
  await page.locator('.restaurant-pick').first().click()
  await page.locator('.add-dish').first().click()
  await button('Keep current cart').waitFor()
  await button('Close').focus()
  await page.keyboard.press('Shift+Tab')
  assert.ok(await button('Switch restaurant').evaluate((el) => el === document.activeElement))
  await page.keyboard.press('Tab')
  assert.ok(await button('Close').evaluate((el) => el === document.activeElement))
  await click('Keep current cart')
  await click('Explore')
  await page.getByLabel('Search menus').fill('desserts')
  await page.locator('.restaurant-pick').first().click()
  await page.locator('.add-dish').first().click()
  await click('Switch restaurant')
  await page.locator('.turn:last-child .preview').waitFor()
  await send('clear cart')
  await click('My profile')
  // Simulate a server restart/expired session token before clicking Sign out.
  run('DELETE FROM sessions')
  await click('Sign out')
  await button('Sign in').waitFor()
  await click('Sign in')
  await page.getByLabel('Email').fill('ui@example.com')
  await page.getByLabel('Password').fill('ui-test-password')
  await page.locator('form .primary').click()
  await click('My profile')
  assert.equal(await page.getByLabel('Delivery address').inputValue(), '42 MG Road')
  await visible('ETA from city centre')
  await page.route('**/api/logout', (r) => r.abort())
  await click('Sign out')
  await button('Sign in').waitFor()
  assert.equal(await page.locator('.account, .dialog, .conversation').count(), 0)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('twiggy')), null)
  await page.reload()
  await button('Sign in').waitFor()
  await shot('welcome-phone')
  assert.deepEqual(guestRequests, [])
  await click('Create account')
  await page.getByLabel('Email').fill('ui@example.com')
  await page.getByLabel('Password').fill('wrong-password')
  await page.getByLabel('Delivery address').fill('Another demo address')
  await page.locator('form .primary').click()
  await visible('Email already registered.')
  await click('Already registered? Sign in')
  await page.locator('form .primary').click()
  await visible('Email or password is incorrect.')
  await page.getByLabel('Password').fill('ui-test-password')
  await page.locator('form .primary').click()
  await button('My profile').waitFor()
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        this.onerror({ error: 'not-allowed' })
        this.onend()
      }
    }
  })
  await click('Voice input')
  await page.getByText(/Microphone access/).waitFor()
  assert.equal(await button('Voice input').getAttribute('aria-pressed'), 'false')
  await send('clear cart')
  await click('New chat')
  await page.evaluate(() => {
    let attempts = 0
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: attempts++ ? 'desserts' : 'dosa' }]] })
      }
      stop() {
        this.onend()
      }
    }
  })
  const input = page.getByLabel('Message Genie')
  await input.fill('show me')
  await click('Voice input')
  await visible('Listening in English · Tap the mic to stop')
  assert.ok(await button('Send message').isDisabled())
  await click('Voice input')
  assert.equal(await input.inputValue(), 'show me dosa')
  await click('Retry voice')
  await click('Voice input')
  assert.equal(await input.inputValue(), 'show me desserts')
  await click('Send message')
  await page.locator('.choice').first().waitFor()
  await send('cheapest one')
  await visible('Order preview')
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: this.lang === 'hi-IN' ? 'हाँ' : 'yes' }]] })
        this.onend()
      }
    }
  })
  await page.evaluate(() => {
    window.speechSynthesis.speak = (utterance) => {
      window.lastSpoken = [utterance.lang, utterance.text]
    }
  })
  await click('Toggle spoken replies')
  await click('Voice language')
  await send('Review my cart')
  const [lang, spoken] = await page.evaluate(() => window.lastSpoken)
  assert.equal(lang, 'hi-IN')
  assert.match(spoken, /रुपये/)
  assert.match(spoken, /मिनट/)
  await click('Voice input')
  assert.equal(await input.inputValue(), 'हाँ')
  assert.equal(await page.getByText('Placed', { exact: true }).count(), 0)
  await click('Send message')
  await visible('Placed')
  assert.deepEqual(await page.evaluate(() => window.lastSpoken), ['hi-IN', 'आपका ऑर्डर हो गया है।'])
  run('DELETE FROM sessions')
  await send('show me options')
  await button('Sign in').waitFor()
  assert.equal(await page.locator('.composer').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS desktop + mobile, signup, preferences, recommendations, cart, checkout, live SSE, cancellation, audio toggle, logout',
  )
} catch (err) {
  await shot('failure')
  console.error(errors)
  throw err
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
