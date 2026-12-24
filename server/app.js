import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import {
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
import { updateProfile, history, cart } from './commerce.js'
import { chat, expireChats, forget } from './genie.js'
import { groqEnabled } from './groq.js'
import { invite, revoke, join } from './group.js'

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
app.get('/api/me', (req, res) => {
  const u = user(req.uid)
  res.json({ email: u.email, profile: u.profile, cart: cart(u), orders: history(u) })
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
  forget(req.token)
  res.json({ ok: true })
})
app.post('/api/chat', limit(180), (req, res) => {
  req.body = z
    .object({
      message: z.string().trim().min(1).max(600),
      previewVisible: z.boolean().optional(),
      selection: z.object({ restaurant_id: z.string(), dish_id: z.string() }).optional(),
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
    const data = JSON.stringify({ orders, cart: cart(user(req.uid)) })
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
