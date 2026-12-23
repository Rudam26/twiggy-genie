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
  await page.goto(url)
  await visible('Spicy under ₹300')
  await page.evaluate(() => document.fonts.ready)
  await shot('home')
  await click('Sign in')
  await click('New here? Create an account')
  await page.getByLabel('Email').fill('ui@example.com')
  await page.getByLabel('Password').fill('ui-test-password')
  await page.getByLabel('Budget (₹)').fill('3000')
  await page.getByLabel('Delivery address').fill('')
  await page.context().grantPermissions(['geolocation'], { origin: url })
  await page.context().setGeolocation({ latitude: 12.9716, longitude: 77.5946 })
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  )
  await page.route('https://*.tile.openstreetmap.org/**', (route) =>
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
  await visible('MG Road, Bengaluru, Karnataka, 560001')
  await click('Use this location')
  assert.equal(
    await page.getByLabel('Delivery address').inputValue(),
    'MG Road, Bengaluru, Karnataka, 560001',
  )
  await click('Peanut')
  await click('Create account')
  await visible('Peanut')
  await click('South Indian')
  await page.locator('.choice').first().waitFor()
  await shot('options')
  await page.locator('.choice button').first().click()
  await visible('Order preview')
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
  await guest.locator('.dialog .choice button').first().click({ timeout: 5000 })
  await guest.getByRole('status').waitFor({ timeout: 5000 })
  await visible('Review order')
  await guest.close()
  await page.locator('.stepper button').first().click()
  await visible('Review order')
  await click('Review order')
  await page.locator('.turn:last-child .preview .primary').click()
  await visible('Placed')
  await click('New chat')
  await button('My usual').waitFor()
  await click('Edit')
  await page.getByRole('combobox', { name: 'City' }).selectOption('Mumbai')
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
  await click('Save preferences')
  await button('My usual').waitFor()
  await click('Orders')
  run('UPDATE orders SET created=created-15000')
  await visible('Accepted')
  await shot('order')
  await click('Cancel order')
  await visible('Cancelled')
  await click('Close')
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
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  await click('My profile')
  // Simulate a server restart/expired session token before clicking Sign out.
  run('DELETE FROM sessions')
  await click('Sign out')
  await button('Sign in').waitFor()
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
