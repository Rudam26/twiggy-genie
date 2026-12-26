import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import {
  centers,
  atomic,
  authenticate,
  createUser,
  issue,
  signup,
  login,
  user,
  profileSchema,
  hash,
  run,
  cleanup,
  Problem,
  one,
} from './db.js'
import { execute, mcp } from './tools.js'
import {
  updateProfile,
  history,
  cart,
  limits,
  setLimits,
  search,
  menu,
  edit,
  track,
} from './commerce.js'
import { chat, expireChats, forget } from './genie.js'
import { groqEnabled } from './groq.js'
import { invite, revoke, join, breakdown } from './group.js'

export const app = express()
app.disable('x-powered-by')
if (process.env.RENDER) app.set('trust proxy', 1)
app.use(
  helmet({
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        'upgrade-insecure-requests': null,
        'img-src': [
          "'self'",
          'data:',
          'https://tile.openstreetmap.org',
          'https://*.tile.openstreetmap.org',
        ],
        'connect-src': [
          "'self'",
          'https://nominatim.openstreetmap.org',
          'https://api.bigdatacloud.net',
          'https://api.open-meteo.com',
        ],
      },
    },
    strictTransportSecurity: process.env.RENDER ? undefined : false,
  }),
)
app.use(express.json({ limit: '64kb' }))
app.get('/health', (_, res) =>
  res.json({
    ok: true,
    ai: groqEnabled() ? 'groq' : 'nlpjs',
    ...(process.env.RENDER_GIT_COMMIT ? { commit: process.env.RENDER_GIT_COMMIT.slice(0, 7) } : {}),
  }),
)
const limit = (count) =>
  rateLimit({
    windowMs: 60000,
    limit: count,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Please wait a minute and try again.' },
  })
app.use(['/api', '/mcp'], (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (
    req.headers.origin &&
    req.headers.origin !== 'https://' + req.headers.host &&
    req.headers.origin !== 'http://' + req.headers.host
  )
    return res.sendStatus(403)
  next()
})
app.post('/api/eval/token', limit(120), (req, res) =>
  res.json({ token: issue(createUser(profileSchema.parse(req.body))) }),
)
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z.string().min(8).max(128),
})
app.post(['/api/signup', '/api/login'], limit(12), async (req, res) => {
  const { email, password } = credentials.parse(req.body)
  const id = req.path.endsWith('signup')
    ? await signup(email, password, profileSchema.parse(req.body.profile))
    : await login(email, password)
  res.json({ token: issue(id) })
})
app.use(['/api', '/mcp'], authenticate)
app.post('/mcp', mcp)
app.all('/mcp', (_, res) => res.set('Allow', 'POST').sendStatus(405))
// The public judging endpoint issues MCP-only sessions, never web accounts.
app.use('/api', (req, res, next) => {
  if (!user(req.uid).email) return res.status(401).json({ error: 'Sign in to use Genie.' })
  next()
})
app.post('/api/logout', (req, res) => {
  run('DELETE FROM sessions WHERE digest=?', hash(req.token))
  forget(req.token)
  res.json({ ok: true })
})
function basket(u) {
  return {
    ...cart(u),
    rules: limits(u.id),
    members: breakdown(u.id),
    canUndo: !!one('SELECT 1 FROM cart_undo WHERE user_id=? AND revision=?', u.id, u.revision),
  }
}
app.get('/api/me', (req, res) => {
  const u = user(req.uid)
  res.json({ email: u.email, profile: u.profile, cart: basket(u), orders: history(u) })
})
app.post('/api/cart/switch', (req, res) => {
  const input = z
    .strictObject({
      revision: z.int().nonnegative(),
      dish_id: z.string(),
      quantity: z.int().min(1).max(50),
    })
    .parse(req.body)
  atomic(() => edit(user(req.uid), input, { switching: true }))
  forget(req.token)
  res.json(basket(user(req.uid)))
})
app.post('/api/chat/release', (req, res) => {
  const key = z.string().parse(req.body.key)
  const rules = limits(req.uid)
  if (['cap', 'unitPrice', 'diet', 'noChicken'].includes(key)) delete rules[key]
  else rules.exclude_allergens = rules.exclude_allergens.filter((a) => a !== key)
  setLimits(req.uid, rules)
  forget(req.token)
  res.json(basket(user(req.uid)))
})
app.get('/api/explore', (req, res) => {
  const u = user(req.uid)
  const { restaurants } = search(u, { include_closed: true, limit: 20 })
  res.json(
    restaurants.map(({ matches, ...r }) => ({
      ...r,
      dishes: menu(u, { restaurant_id: r.id }).dishes,
    })),
  )
})
app.post('/api/favourite', (req, res) => {
  const { id } = z.object({ id: z.string().regex(/^(D\d{4}|R\d{3})$/) }).parse(req.body)
  const p = user(req.uid).profile
  const saved = new Set(p.favourites ?? [])
  if (saved.has(id)) saved.delete(id)
  else saved.add(id)
  const profile = profileSchema.parse({ ...p, favourites: [...saved] })
  run('UPDATE users SET profile=? WHERE id=?', JSON.stringify(profile), req.uid)
  res.json({ favourites: profile.favourites })
})
app.post('/api/reorder', (req, res) => {
  const id = z.string().parse(req.body.order_id)
  atomic(() => {
    const u = user(req.uid)
    if (cart(u).items.length) throw new Problem('Clear your cart before repeating an order.')
    edit(u, {
      action: 'batch',
      lines: track(u, { order_id: id }).items.map((d) => ({ dish_id: d.id, quantity: d.quantity })),
    })
  })
  res.json(cart(user(req.uid)))
})
// City-level conditions only. Never send a delivery pin to the weather service.
const forecasts = new Map()
app.get('/api/weather', limit(30), async (req, res) => {
  const city = user(req.uid).profile.city
  const [lat, lng] = centers[city]
  let cached = forecasts.get(city)
  if (!cached || cached.until < Date.now()) {
    const url =
      'https://api.open-meteo.com/v1/forecast?latitude=' +
      lat +
      '&longitude=' +
      lng +
      '&current=temperature_2m,precipitation'
    const response = fetch(url, { signal: AbortSignal.timeout(3200) })
      .then((r) => r.json())
      .then(({ current }) => {
        if (!Number.isFinite(current?.temperature_2m)) return null
        return {
          city,
          temperature: Math.round(current.temperature_2m),
          wet: current.precipitation > 0,
        }
      })
      .catch(() => null)
    cached = { response, until: Date.now() + 900000 }
    forecasts.set(city, cached)
  }
  res.json(await cached.response)
})
app.put('/api/profile', (req, res) => {
  const p = updateProfile(req.uid, profileSchema.parse(req.body))
  forget(req.token)
  res.json(p)
})
const coordsSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
})
app.get('/api/geocode', limit(30), async (req, res) => {
  const { lat, lng } = coordsSchema.parse(req.query)
  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse')
    url.searchParams.set('format', 'jsonv2')
    url.searchParams.set('lat', String(lat))
    url.searchParams.set('lon', String(lng))
    url.searchParams.set('zoom', '18')
    url.searchParams.set('addressdetails', '0')
    const r = await fetch(url, {
      headers: {
        'User-Agent': 'twiggy-genie/1.0 (https://github.com/Rudam26/twiggy-genie)',
        'Accept-Language': 'en',
      },
      signal: AbortSignal.timeout(4000),
    })
    if (!r.ok) return res.json({ address: null })
    const data = await r.json()
    const address =
      typeof data?.display_name === 'string' ? data.display_name.trim().slice(0, 180) : ''
    res.json({ address: address || null })
  } catch {
    res.json({ address: null })
  }
})
app.post('/api/group/invite', (req, res) => res.json(invite(req.uid)))
app.post('/api/group/close', (req, res) => {
  revoke(req.uid)
  res.json({ ok: true })
})
app.post('/api/group/join', limit(60), (req, res) => res.json(join(req.uid, req.body)))
app.post('/api/chat/reset', (req, res) => {
  setLimits(req.uid)
  forget(req.token)
  res.json({ ok: true })
})
app.post('/api/chat', limit(180), (req, res) => {
  req.body = z
    .object({
      message: z.string().trim().min(1).max(600),
      previewVisible: z.boolean().optional(),
      selection: z
        .object({
          restaurant_id: z.string(),
          dish_id: z.string(),
          quantity: z.int().min(1).max(50).optional(),
        })
        .optional(),
    })
    .parse(req.body)
  return chat(req, res)
})
app.post('/api/tools/:name', (req, res) =>
  res.json(execute(req.uid, req.params.name, req.body ?? {})),
)
app.get('/api/orders/events', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'X-Accel-Buffering': 'no',
    Connection: 'keep-alive',
  })
  res.flushHeaders()
  let last = '',
    ticks = 0
  function update() {
    if (!one('SELECT 1 FROM sessions WHERE digest=? AND expires>?', hash(req.token), Date.now()))
      return res.end()
    const orders = history({ id: req.uid })
    const data = JSON.stringify({ orders, cart: basket(user(req.uid)) })
    if (last !== data) {
      res.write('data: ' + data + '\n\n')
      last = data
    } else if (++ticks % 15 === 0) res.write(': keepalive\n\n')
  }
  const timer = setInterval(update, 1000)
  res.on('close', () => clearInterval(timer))
  update()
})
app.use(express.static('dist'))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err instanceof z.ZodError)
    return res
      .status(400)
      .json({ error: err.issues.map((i) => i.path.join('.') + ' ' + i.message).join(', ') })
  if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
  if (err.status === 400 || err.status === 413)
    return res.status(err.status).json({ error: 'Invalid JSON or request size.' })
  console.error(err)
  res.status(500).json({ error: 'Something went wrong.' })
})
setInterval(() => {
  expireChats()
  cleanup()
}, 3600000).unref()
