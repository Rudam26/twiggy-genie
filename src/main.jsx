import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { mealAt, preferences } from '../shared/preferences.js'
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock3,
  ShoppingBag,
  MapPin,
  ReceiptText,
  Mic,
  Plus,
  Minus,
  IndianRupee,
  ShieldCheck,
  Leaf,
  Pencil,
  UserRound,
  Flame,
  Sparkles,
  Volume2,
  VolumeX,
  Check,
  LoaderCircle,
  Trash2,
  Utensils,
  CircleAlert,
  UsersRound,
  RotateCcw,
} from 'lucide-react'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/bricolage-grotesque/index.css'
import { Genie, Bag } from './Art.jsx'
import { Modal, Profile, initial, diets, display } from './Profile.jsx'
import { Group } from './Group.jsx'
import { Explore } from './Explore.jsx'
import { Delivery } from './Delivery.jsx'
import { Compass } from 'lucide-react'
import './style.css'

const money = (n) => '₹' + n.toLocaleString('en-IN')
const photos = [
  'North Indian',
  'South Indian',
  'Chinese',
  'Street Food',
  'Desserts',
  'Biryani',
  'Healthy',
  'Seafood',
]
const stages = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']
const statusName = (s) => display(s.toLowerCase().replaceAll('_', ' '))
const auth = () =>
  sessionStorage.twiggy ? { Authorization: 'Bearer ' + sessionStorage.twiggy } : {}
function checkSession(res, token) {
  if (res.status === 401 && token && token === sessionStorage.twiggy) {
    window.dispatchEvent(new Event('session-expired'))
  }
}
async function api(path, data, method = data ? 'POST' : 'GET') {
  const token = sessionStorage.twiggy
  const res = await fetch('/api/' + path, {
    method,
    headers: { ...auth(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  checkSession(res, token)
  const result = await res
    .json()
    .catch(() => ({ error: 'Could not connect to Twiggy. Please try again.' }))
  if (!res.ok) throw new Error(result.error)
  return result
}
async function stream(path, options, onData) {
  const token = sessionStorage.twiggy
  const res = await fetch('/api/' + path, {
    headers: { ...auth(), 'Content-Type': 'application/json' },
    ...options,
  })
  checkSession(res, token)
  if (!res.ok) throw new Error((await res.json()).error)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  let completed = false
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const parts = (buffer + value).split('\n')
    buffer = parts.pop()
    for (const line of parts)
      if (line && !line.startsWith(':')) {
        const data = JSON.parse(line.replace(/^data: /, ''))
        if (data.type === 'done') completed = true
        onData(data)
      }
  }
  if (path === 'chat' && !completed) throw new Error('Incomplete response')
}
function hindiReply(event) {
  if (event.cart) {
    const c = event.cart
    const dishes = c.items.map((d) => d.quantity + ' ' + d.name).join(' और ')
    return (
      dishes +
      '। कुल ' +
      c.total +
      ' रुपये। लगभग ' +
      c.eta_minutes +
      ' मिनट में ' +
      c.address +
      '। ' +
      (event.kind === 'second' ? 'दो हज़ार से ज़्यादा है, फिर से पुष्टि करें।' : 'क्या मैं ऑर्डर कर दूँ?')
    )
  }
  if (event.kind === 'placed') return 'आपका ऑर्डर हो गया है।'
  if (event.kind === 'cancelled') return 'आपका ऑर्डर रद्द हो गया है।'
  if (event.kind === 'declined') return 'कोई ऑर्डर नहीं किया गया।'
  if (event.kind === 'empty') return 'कार्ट खाली है।'
  if (event.kind === 'refuse') return 'यह अनुरोध पूरा नहीं हुआ। कृपया स्क्रीन पर कारण देखें।'
  if (event.choices?.length)
    return (
      'आपके विकल्प हैं। ' +
      event.choices.map((d) => d.name + ' ' + d.price * (event.optionQty ?? 1) + ' रुपये').join('। ')
    )
  if (event.kind === 'clarify') return 'कृपया स्क्रीन पर सवाल देखें और अपनी पसंद बताएं।'
  return 'कृपया स्क्रीन पर जानकारी देखें।'
}
function Photo({ name }) {
  const index = photos.indexOf(name)
  return index < 0 ? <Utensils size={23} /> : <span className={'photo photo' + index} />
}
function Welcome({ send, profile, memory }) {
  const moment = mealAt()
  const categories = ['North Indian', 'South Indian', 'Chinese', 'Desserts']
  if (['Mumbai', 'Hyderabad', 'Chennai'].includes(profile.city))
    categories.splice(
      0,
      4,
      'Biryani',
      'South Indian',
      profile.city === 'Hyderabad' ? 'Healthy' : 'Chinese',
      profile.city === 'Mumbai' ? 'Street Food' : 'Seafood',
    )
  if (profile.city === 'Delhi') categories[1] = 'Street Food'
  return (
    <div className="welcome">
      <Genie />
      <h1>
        What are you <em>craving?</em>
      </h1>
      <p>
        {profile.displayName ? profile.displayName + ', tell' : 'Tell'} me what you’re in the mood
        for. I’ll find it for you.
      </p>
      <div className="cuisines">
        {categories.map((name) => (
          <button key={name} onClick={() => send('Show me ' + name + ' options')}>
            <Photo name={name} />
            <span>
              {name}
              <ArrowUpRight size={16} />
            </span>
          </button>
        ))}
      </div>
      <div className="chips">
        <button onClick={() => send('Something spicy under ₹300')}>
          <Flame size={17} />
          Spicy under ₹300
        </button>
        <button onClick={() => send('Show me food that arrives in 30 minutes')}>
          <Clock3 size={16} />
          In 30 minutes
        </button>
        <button onClick={() => send(memory ? 'My usual' : 'Surprise me with ' + moment)}>
          {memory ? <RotateCcw size={16} /> : <Sparkles size={16} />}{' '}
          {memory ? 'My usual' : 'Surprise me'}
        </button>
        {memory && (
          <button onClick={() => send('Suggest ' + moment + ' picks for me')}>
            <Sparkles size={16} /> Picks for me
          </button>
        )}
      </div>
    </div>
  )
}
function Cart({ me, open, edit, send, busy, previewed }) {
  const { cart, profile } = me
  const count = cart.items.reduce((s, d) => s + d.quantity, 0)
  return (
    <aside>
      <section className="panel cart">
        <div className="section-title row">
          <ShoppingBag size={21} />
          <h2>Your cart</h2>
          <span className="count">{count}</span>
          {!!count && (
            <>
              <button className="link clear" onClick={() => open('group')}>
                <UsersRound size={16} /> Share
              </button>
              <button
                className="icon"
                aria-label="Clear cart"
                onClick={() => send('Clear cart')}
                disabled={busy}
              >
                <Trash2 size={17} />
              </button>
            </>
          )}
        </div>
        {!count ? (
          <div className="empty">
            <Bag />
            <h3>Your cart is empty</h3>
            <p>
              As you chat with Genie, your
              <br /> picks will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="cart-scroll">
              <strong>{cart.restaurant.name}</strong>
              <small>
                {cart.eta_minutes} min · {cart.city}
              </small>
              {cart.items.map((d) => (
                <div className="line" key={d.id}>
                  <div className="row between">
                    <strong>{d.name}</strong>
                    <b>{money(d.price * d.quantity)}</b>
                  </div>
                  <div className="row between">
                    <small>
                      {d.veg_type} · Spice {d.spice_level}/5
                    </small>
                    <div className="stepper">
                      <button
                        aria-label={'Decrease ' + d.name}
                        disabled={busy}
                        onClick={() => edit(d, -1)}
                      >
                        <Minus size={14} />
                      </button>
                      {d.quantity}
                      <button
                        disabled={busy}
                        aria-label={'Increase ' + d.name}
                        onClick={() => edit(d, 1)}
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="checkout">
              {cart.members?.length > 0 && (
                <details className="shares">
                  <summary>Group split · {cart.members.length} guests</summary>
                  {cart.members.map((m, i) => (
                    <div key={i}>
                      <b>
                        {m.label} · {money(m.subtotal)}
                      </b>
                      <small>{m.lines.map((d) => d.qty + ' × ' + d.name).join(', ')}</small>
                    </div>
                  ))}
                  <strong>
                    Your share ·{' '}
                    {money(cart.total - cart.members.reduce((s, m) => s + m.subtotal, 0))}
                  </strong>
                </details>
              )}
              <div className="row between balance">
                <small>
                  {money(Math.abs(cart.budget - cart.total))}{' '}
                  {cart.total > cart.budget ? 'over budget' : 'remaining'}
                </small>
                {cart.canUndo && (
                  <button disabled={busy} className="link" onClick={() => send('Undo')}>
                    Undo
                  </button>
                )}
              </div>
              <div className="row between">
                <h3>Total</h3>
                <h3>{money(cart.total)}</h3>
              </div>
              <button
                className="primary"
                disabled={busy || cart.total > cart.budget}
                onClick={() => send(previewed ? 'Yes' : 'Review my cart')}
              >
                {previewed ? 'Yes, place order' : 'Review order'} <ChevronRight size={17} />
              </button>
            </div>
          </>
        )}
      </section>
      <section className="panel prefs">
        <div className="section-title row between">
          <h2>Preferences</h2>
          <button className="link" onClick={() => open('profile')}>
            <Pencil size={14} /> Edit
          </button>
        </div>
        {[
          [Leaf, 'Diet', diets[profile.diet]],
          [ShieldCheck, 'Allergies', profile.allergens.map(display).join(', ') || 'None'],
          [
            IndianRupee,
            cart.budget < profile.budget ? 'Chat budget' : 'Budget',
            money(cart.budget),
          ],
        ].map(([Icon, label, value]) => (
          <div className="pref row" key={label}>
            <Icon size={17} />
            {label}
            <b>{value}</b>
          </div>
        ))}
      </section>
    </aside>
  )
}
function Order({ order, cancel, track, reorder }) {
  const i = stages.indexOf(order.status)
  return (
    <div className="order">
      <div className="row between">
        <strong>{order.restaurant.name}</strong>
        <strong>{money(order.total)}</strong>
      </div>
      <p>{order.items.map((d) => d.quantity + ' × ' + d.name).join(', ')}</p>
      {i >= 0 && (
        <div className="progress">
          {stages.map((s, j) => (
            <span key={s} className={i >= j ? 'reached' : ''} />
          ))}
        </div>
      )}
      <div className="row between">
        <b>{statusName(order.status)}</b>
        {track && i >= 0 && (
          <button className="link" onClick={() => track(order.order_id)}>
            Track delivery
          </button>
        )}
        {reorder && (
          <button className="link" onClick={() => reorder(order.order_id)}>
            Reorder
          </button>
        )}
        {i >= 0 && i < 2 && (
          <button className="link" onClick={() => cancel(order.order_id)}>
            Cancel order
          </button>
        )}
      </div>
    </div>
  )
}
function Message({ m, send, orders, cancel, latest, busy, track }) {
  const order = orders.find((o) => o.order_id === m.order?.order_id) || m.order
  return (
    <div className="turn">
      <div className="user-text">{m.question}</div>
      <div className="answer">
        <Genie small />
        <div>
          {m.tools.length > 0 && (
            <details>
              <summary>
                {m.tools.length} tool {m.tools.length === 1 ? 'call' : 'calls'}{' '}
                <ChevronDown size={14} />
              </summary>
              <small>
                {m.engine === 'groq'
                  ? 'Groq'
                  : m.fallback
                    ? 'Local fallback · ' + m.fallback
                    : 'Local processing'}
                {m.usage?.requests ? ' · ' + m.usage.requests + ' model requests' : ''}
              </small>
              {m.tools.map((t, i) => (
                <div key={i} className="trace">
                  {t.ok === undefined ? (
                    <LoaderCircle className="loading" size={14} />
                  ) : t.ok ? (
                    <Check size={14} />
                  ) : (
                    <CircleAlert size={14} />
                  )}
                  <code>{t.name}</code>
                  <small>{t.ms != null ? t.ms + ' ms' : '…'}</small>
                  {Object.keys(t.args).length > 0 && (
                    <small>
                      {Object.entries(t.args)
                        .map(([k, v]) => k.replaceAll('_', ' ') + ' ' + String(v))
                        .join(' · ')}
                    </small>
                  )}
                </div>
              ))}
            </details>
          )}
          <div className="reply">
            {m.text || <span className="thinking">Finding the right tools…</span>}
          </div>
          {latest && m.quick && (
            <div className="row quick">
              {m.quick.map((q) => (
                <button key={q} disabled={busy} className="secondary" onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}
          {m.choices?.length > 1 && (
            <details className="comparison">
              <summary>Compare dishes</summary>
              <table>
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Total</th>
                    <th>ETA</th>
                    <th>Spice</th>
                  </tr>
                </thead>
                <tbody>
                  {m.choices.map((d) => (
                    <tr key={d.id}>
                      <td>{d.name}</td>
                      <td>{money(d.price * (m.optionQty ?? 1))}</td>
                      <td>{d.eta_minutes}m</td>
                      <td>{d.spice_level}/5</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
          {m.choices?.map((d) => (
            <div className="choice row" key={d.id}>
              <Photo name={d.restaurant.cuisine} />
              <div>
                <strong>
                  {m.optionQty > 1 ? m.optionQty + ' × ' : ''}
                  {d.name}
                </strong>
                <small>
                  {d.restaurant.name} · {d.eta_minutes} min · ★ {d.rating}
                </small>
                <small>
                  {d.veg_type} · Spice {d.spice_level}/5{' '}
                  {d.allergens.length ? ' · ' + d.allergens.join(', ') : ''}
                </small>
                {m.why?.[d.id] && <small className="match-reasons">{m.why[d.id]}</small>}
              </div>
              <b>{money(d.price * (m.optionQty ?? 1))}</b>
              <button
                className="icon"
                aria-label={'Add ' + d.name}
                disabled={busy}
                onClick={() =>
                  send('Add ' + (m.optionQty > 1 ? m.optionQty + ' × ' : '') + d.name, {
                    restaurant_id: d.restaurant_id,
                    dish_id: d.id,
                    quantity: m.optionQty ?? 1,
                  })
                }
              >
                <Plus size={18} />
              </button>
            </div>
          ))}
          {m.cart && (
            <div className="preview">
              <div className="row between">
                <strong>{m.kind === 'second' ? 'Confirm again' : 'Order preview'}</strong>
                <b>{money(m.cart.total)}</b>
              </div>
              {m.cart.items.map((d) => (
                <div key={d.id}>
                  <p>
                    {d.quantity} × {d.name}
                  </p>
                  <small>
                    {display(d.veg_type)} · Spice {d.spice_level}/5 ·{' '}
                    {d.allergens.length
                      ? 'Contains ' + d.allergens.map(display).join(', ')
                      : 'No allergens listed'}
                  </small>
                </div>
              ))}
              {m.reasons && <small className="match-reasons">{m.reasons.join(' · ')}</small>}
              {latest && (
                <div className="row">
                  <button className="primary" disabled={busy} onClick={() => send('Yes')}>
                    {m.kind === 'second' ? 'Yes, confirm again' : 'Yes, place order'}
                  </button>
                  <button className="secondary" disabled={busy} onClick={() => send('No')}>
                    Not now
                  </button>
                </div>
              )}
            </div>
          )}
          {order && <Order order={order} cancel={cancel} track={track} />}
        </div>
      </div>
    </div>
  )
}
function Brand() {
  return (
    <div className="brand row">
      <img src="/twiggy.svg" alt="" />
      twiggy
    </div>
  )
}
function App() {
  const [account, setAccount] = useState(null)
  const [loading, setLoading] = useState(Boolean(sessionStorage.twiggy))
  const [notice, setNotice] = useState('')
  const [tab, open] = useState('')
  const invited = /^#group=[a-f0-9]{64}$/.test(location.hash)
  function clearSession(message) {
    sessionStorage.removeItem('twiggy')
    setAccount(null)
    setNotice(message)
    setLoading(false)
    open('')
  }
  async function restore() {
    setNotice('')
    try {
      const data = await api('me')
      if (!data.email) return clearSession('Please sign in to continue.')
      setAccount(data)
      setLoading(false)
      open('')
    } catch {
      if (sessionStorage.twiggy)
        setNotice('We couldn’t load your account. Check your connection and try again.')
    }
  }
  useEffect(() => {
    const expired = () => clearSession('Your session ended. Please sign in again.')
    window.addEventListener('session-expired', expired)
    if (sessionStorage.twiggy) restore()
    return () => window.removeEventListener('session-expired', expired)
  }, [])
  async function login(mode, profile, credentials) {
    const result = await api(mode, { ...credentials, profile })
    sessionStorage.twiggy = result.token
    setLoading(true)
    await restore()
  }
  function logout() {
    const request = api('logout', {})
    if (invited) history.replaceState(null, '', location.pathname)
    clearSession('You’re signed out.')
    request.catch(() => {
      if (!sessionStorage.twiggy)
        setNotice('Signed out on this device. We couldn’t reach the server to end the session.')
    })
  }
  if (loading)
    return (
      <main className="startup">
        <Genie />
        {notice || 'Getting Genie ready…'}
        {notice && (
          <>
            <button className="primary" onClick={restore}>
              Retry
            </button>
            <button className="text-link" onClick={logout}>
              Sign out
            </button>
          </>
        )}
      </main>
    )
  if (account) return <Workspace account={account} logout={logout} />
  return (
    <>
      <header inert={!!tab}>
        <nav className="row between">
          <Brand />
          <button className="secondary" onClick={() => open('login')}>
            Sign in
          </button>
        </nav>
      </header>
      <main className="landing" inert={!!tab}>
        <section>
          <div className="eyebrow row">
            <Sparkles size={17} /> Twiggy Genie
          </div>
          <h1>
            {invited ? (
              <>
                Join a <em>group order.</em>
              </>
            ) : (
              <>
                What are you <em>craving?</em>
              </>
            )}
          </h1>
          <p>
            {invited
              ? 'Sign in or create an account to choose your dish. Your friend will review the group cart and place the order.'
              : 'Tell Genie what you feel like eating. Get picks that fit your diet, budget and delivery time, then review your cart before ordering.'}
          </p>
          <button className="primary" onClick={() => open('signup')}>
            Create account <ArrowUpRight size={18} />
          </button>
          <small>Demo only · No real charges or deliveries</small>
          {notice && <p role="status">{notice}</p>}
        </section>
        <div className="meal-grid" aria-hidden="true">
          {['South Indian', 'North Indian', 'Chinese', 'Desserts'].map((name) => (
            <Photo key={name} name={name} />
          ))}
          <div>
            <Genie small />
          </div>
        </div>
      </main>
      {tab && <Profile mode={tab} me={{ profile: initial }} close={() => open('')} save={login} />}
    </>
  )
}
function Workspace({ account, logout }) {
  const [me, setMe] = useState(account),
    [modal, open] = useState(''),
    [messages, setMessages] = useState([])
  const [input, setInput] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [listening, setListening] = useState(false),
    [sound, setSound] = useState(false)
  const [language, setLanguage] = useState('en-IN')
  const [switchTo, setSwitch] = useState(null)
  const [groupNote, note] = useState('')
  const lastMembers = useRef(null)
  const [voicePrefix, setVoicePrefix] = useState(null)
  const [tracked, setTracked] = useState('')
  const delivery = me.orders.find((o) => o.order_id === tracked)
  function track(id) {
    setTracked(id)
    open('tracking')
  }
  async function reorder(order_id) {
    if (busy) return
    setBusy(true)
    try {
      await api('reorder', { order_id })
      await refresh()
      await send('Review my cart')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const [session, setSession] = useState(0)
  const [code, setCode] = useState(location.hash.match(/^#group=([a-f0-9]{64})$/)?.[1])
  function closeGroup() {
    setCode(null)
    history.replaceState(null, '', location.pathname)
    open('')
  }
  const chat = useRef(null),
    mic = useRef(null),
    box = useRef(null)
  const refresh = async () => setMe(await api('me'))
  const [online, setOnline] = useState(false)
  async function saveProfile(tab, p) {
    await api('profile', p, 'PUT')
    await refresh()
    setMessages([])
    open('')
    setSession((n) => n + 1)
  }
  useEffect(() => {
    return () => {
      mic.current?.abort()
      window.speechSynthesis?.cancel()
    }
  }, [])
  useEffect(() => {
    if (code) open('join')
    const controller = new AbortController()
    let timer
    const listen = () =>
      stream('orders/events', { signal: controller.signal }, (data) => {
        if (controller.signal.aborted) return
        setOnline(true)
        const shares = JSON.stringify(data.cart.members)
        if (!data.cart.items.length) note('')
        else if (lastMembers.current && lastMembers.current !== shares)
          note('Group cart updated. Review your total before confirming.')
        lastMembers.current = shares
        setMe((m) => (data.cart.revision < m.cart.revision ? m : { ...m, ...data }))
        setMessages((ms) => {
          const preview = ms.at(-1)?.cart
          if (!preview || data.cart.revision <= preview.revision) return ms
          return ms.map((m) => ({ ...m, stale: true }))
        })
      })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) {
            setOnline(false)
            timer = setTimeout(listen, 4000)
          }
        })
    listen()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [session])
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight
  }, [messages])
  useEffect(() => {
    if (error) {
      const timer = setTimeout(() => setError(''), 6000)
      return () => clearTimeout(timer)
    }
  }, [error])
  useEffect(() => {
    if (groupNote) {
      const timer = setTimeout(() => note(''), 5000)
      return () => clearTimeout(timer)
    }
  }, [groupNote])
  const updateLast = (fn) => setMessages((ms) => [...ms.slice(0, -1), fn(ms.at(-1))])
  async function send(value, selection) {
    const question = value.trim()
    if (!question || busy || listening) return
    if (selection && me.cart.restaurant && selection.restaurant_id !== me.cart.restaurant.id) {
      setSwitch({ ...selection, revision: me.cart.revision })
      open('switch')
      return
    }
    setVoicePrefix(null)
    open('')
    setBusy(true)
    setInput('')
    setError('')
    setMessages((ms) => [...ms, { question, tools: [], text: '' }])
    try {
      await stream(
        'chat',
        {
          method: 'POST',
          body: JSON.stringify({ message: question, selection, previewVisible: previewed }),
        },
        (event) => {
          updateLast((m) => {
            if (event.type === 'tool') return { ...m, tools: [...m.tools, event] }
            if (event.type === 'result')
              return { ...m, tools: [...m.tools.slice(0, -1), { ...m.tools.at(-1), ...event }] }
            if (event.type === 'delta') return { ...m, text: m.text + event.text }
            return { ...m, ...event }
          })
          if (event.type === 'done' && sound && window.speechSynthesis) {
            speechSynthesis.cancel()
            const hindi = language === 'hi-IN' || /[\u0900-\u097f]/.test(question)
            const say = new SpeechSynthesisUtterance(hindi ? hindiReply(event) : event.text)
            say.lang = hindi ? 'hi-IN' : 'en-IN'
            speechSynthesis.speak(say)
          }
        },
      )
      await refresh()
    } catch (e) {
      await refresh().catch(() => {})
      setError(e.message)
      updateLast((m) => ({
        ...m,
        text: 'The connection was interrupted. Check your cart and orders before trying again.',
      }))
    } finally {
      setBusy(false)
    }
  }
  async function edit(d, delta) {
    setBusy(true)
    try {
      await api('tools/add_to_cart', {
        action: delta > 0 ? 'add' : 'decrement',
        dish_id: d.id,
        quantity: 1,
      })
      await refresh()
      setMessages((ms) => ms.map((m) => ({ ...m, stale: true })))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function cancel(order_id) {
    try {
      await api('tools/cancel_order', { order_id })
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }
  async function reset() {
    if (busy) return
    setBusy(true)
    note('')
    setInput('')
    setVoicePrefix(null)
    mic.current?.abort()
    window.speechSynthesis?.cancel()
    box.current?.focus()
    try {
      await api('chat/reset', {})
      setMessages([])
      await refresh()
      open('')
    } finally {
      setBusy(false)
    }
  }
  function voice(retry = false) {
    if (listening) {
      mic.current?.stop()
      return
    }
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition)
      return setError('Voice input is unavailable in this browser. Try Chrome or use the keyboard.')
    setError('')
    try {
      const r = new Recognition()
      r.lang = language
      r.interimResults = true
      const before = retry ? voicePrefix : input.trim()
      setVoicePrefix(before)
      if (retry) setInput(before)
      r.onresult = (e) => {
        if (mic.current !== r) return
        const transcript = Array.from(e.results, (result) => result[0].transcript.trim()).join(' ')
        setInput([before, transcript].filter(Boolean).join(' ').slice(0, 600))
        box.current?.focus()
      }
      r.onerror = (e) => {
        const hints = {
          'not-allowed':
            'Microphone access is blocked. Allow it in your browser settings or type your request.',
          'service-not-allowed':
            'Speech recognition is disabled in this browser. Try Chrome or type your request.',
          network:
            'Voice recognition couldn’t connect. Try Chrome with internet access or type your request.',
          'audio-capture': 'No microphone is available. Connect a microphone or type your request.',
        }
        if (e.error !== 'aborted')
          setError(hints[e.error] || 'I didn’t hear anything. Tap the microphone and try again.')
      }
      r.onend = () => {
        mic.current = null
        setListening(false)
      }
      mic.current = r
      setListening(true)
      window.speechSynthesis?.cancel()
      r.start()
    } catch {
      setListening(false)
      mic.current = null
      setError('Couldn’t start voice input. Try Chrome or type your request.')
    }
  }
  const latest = messages.at(-1)
  const previewed =
    !latest?.stale &&
    latest?.cart?.revision === me.cart.revision &&
    ['preview', 'second'].includes(latest?.kind)
  const rules = me.cart.rules ?? {}
  const chips = [
    ['diet', rules.diet],
    ['cap', rules.cap != null ? money(rules.cap) + ' limit' : null],
    ['unitPrice', rules.unitPrice != null ? money(rules.unitPrice) + ' each' : null],
    ['noChicken', rules.noChicken ? 'No chicken' : null],
    ...(rules.exclude_allergens ?? []).map((a) => [a, 'No ' + display(a)]),
  ].filter(([, v]) => v)
  async function releaseRule(key) {
    setBusy(true)
    try {
      await api('chat/release', { key })
      await refresh()
      setMessages((ms) => ms.map((m) => ({ ...m, stale: true })))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function switchRestaurant() {
    setBusy(true)
    try {
      const { dish_id, quantity = 1, revision } = switchTo
      await api('cart/switch', { dish_id, quantity, revision })
      await refresh()
      open('')
      await send('Review my cart')
    } catch (e) {
      setError(e.message)
      open('')
    } finally {
      setBusy(false)
    }
  }
  const count = me.cart.items.reduce((n, d) => n + d.quantity, 0)
  const live = me.orders.some((o) => !['CANCELLED', 'DELIVERED'].includes(o.status))
  const cart = <Cart {...{ me, open, send, edit, busy, previewed }} />
  return (
    <>
      <header inert={!!modal}>
        <nav className="row">
          <Brand />
          <button className="location row" onClick={() => open('profile')}>
            <MapPin size={18} />
            {me.profile.city}
            <ChevronDown size={15} />
          </button>
          <button
            className="mobile header-cart"
            aria-label="Your cart"
            onClick={() => open('cart')}
          >
            <ShoppingBag size={19} /> {count || null}
          </button>
          <div className="nav-actions row">
            <button className="active" onClick={() => box.current?.focus()}>
              <Sparkles size={17} />
              Genie
            </button>
            <button className="explore-nav" aria-label="Explore" onClick={() => open('explore')}>
              <Compass size={19} />
              <span>Explore</span>
            </button>
            <button className="orders" aria-label="Orders" onClick={() => open('orders')}>
              <ReceiptText size={18} />
              <span>Orders</span>
              {live && <i />}
            </button>
            <button className="account" aria-label="My profile" onClick={() => open('profile')}>
              <UserRound size={17} />
              <span>{me.profile.displayName || me.email.split('@')[0]}</span>
              <span className="mobile">Account</span>
            </button>
          </div>
        </nav>
      </header>
      <main className="workspace" inert={!!modal}>
        <section className="panel chat">
          <div className="chat-head row">
            <Genie small />
            <h2>Genie</h2>
            <span className="online">
              <i className={online ? '' : 'reconnecting'} />
              {online ? 'Online' : 'Connecting…'}
            </span>
            <div className="grow" />
            <button
              className="icon speaker"
              title={sound ? 'Mute replies' : 'Read replies aloud'}
              aria-label="Toggle spoken replies"
              aria-pressed={sound}
              onClick={() => {
                if (sound) window.speechSynthesis?.cancel()
                setSound(!sound)
              }}
            >
              {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button
              className="new"
              disabled={busy}
              onClick={() => reset().catch((e) => setError(e.message))}
            >
              <Plus size={16} /> New chat
            </button>
          </div>
          {groupNote && (
            <small className="group-note" role="status">
              {groupNote}
            </small>
          )}
          {chips.length > 0 && (
            <div className="rule-chips" aria-label="Chat restrictions">
              {chips.map(([k, v]) => (
                <button
                  key={k}
                  disabled={busy}
                  onClick={() => releaseRule(k)}
                  aria-label={'Remove chat limit ' + v}
                >
                  {v} ×
                </button>
              ))}
            </div>
          )}
          <div className="conversation" ref={chat} aria-live="polite">
            {!messages.length ? (
              <Welcome
                send={send}
                profile={me.profile}
                memory={preferences(me.orders, me.profile)}
              />
            ) : (
              messages.map((m, i) => (
                <Message
                  key={i}
                  m={m}
                  latest={i === messages.length - 1 && !m.stale}
                  orders={me.orders}
                  {...{ send, cancel, busy, track }}
                />
              ))
            )}
          </div>
          <div className="composer-wrap">
            <form
              className="composer row"
              onSubmit={(e) => {
                e.preventDefault()
                send(input)
              }}
            >
              <input
                ref={box}
                aria-label="Message Genie"
                maxLength="600"
                placeholder={
                  listening ? 'Listening…' : language === 'hi-IN' ? 'कुछ पूछें…' : 'Ask Genie…'
                }
                value={input}
                onChange={(e) => {
                  setVoicePrefix(null)
                  setInput(e.target.value)
                }}
              />
              <button
                type="button"
                className="lang"
                disabled={listening}
                aria-label="Voice language"
                title="Switch English / Hindi"
                onClick={() => setLanguage(language === 'en-IN' ? 'hi-IN' : 'en-IN')}
              >
                {language === 'en-IN' ? 'EN' : 'हिं'}
              </button>
              <button
                type="button"
                className={'icon mic ' + (listening ? 'recording' : '')}
                onClick={() => voice()}
                aria-label="Voice input"
                aria-pressed={listening}
                title={listening ? 'Stop listening' : 'Speak your request'}
                disabled={busy}
              >
                <Mic size={21} />
              </button>
              <button
                className="send"
                aria-label="Send message"
                disabled={busy || listening || !input.trim()}
              >
                {busy ? <LoaderCircle className="loading" /> : <ArrowUp size={22} />}
              </button>
            </form>
            <small className="footer">
              {listening ? (
                <span role="status">
                  Listening in {language === 'en-IN' ? 'English' : 'Hindi'} · Tap the mic to stop
                </span>
              ) : voicePrefix !== null ? (
                <>
                  Review before sending
                  <button
                    className="link"
                    type="button"
                    disabled={busy}
                    onClick={() => voice(true)}
                  >
                    Retry voice
                  </button>
                </>
              ) : (
                <>
                  <ShieldCheck size={14} /> Genie always asks before placing an order
                </>
              )}
            </small>
          </div>
        </section>
        {cart}
        {!!count && (
          <button className="mobile-cart" onClick={() => open('cart')}>
            <ShoppingBag size={16} />
            {count} · {money(me.cart.total)}
            <span>View cart →</span>
          </button>
        )}
      </main>
      {modal === 'switch' && (
        <Modal title="Switch restaurant?" close={() => open('')}>
          <p>
            This will replace your {money(me.cart.total)} cart from {me.cart.restaurant?.name} and
            close any group link. Your chat restrictions will stay active.
          </p>
          <div className="row">
            <button className="secondary" disabled={busy} onClick={() => open('')}>
              Keep current cart
            </button>
            <button className="primary" disabled={busy} onClick={switchRestaurant}>
              Switch restaurant
            </button>
          </div>
        </Modal>
      )}
      {(modal === 'group' || modal === 'join') && (
        <Group
          code={modal === 'join' ? code : null}
          api={api}
          close={closeGroup}
          editProfile={() => open('profile')}
        />
      )}
      {modal === 'cart' && (
        <Modal title="Your picks" close={() => open('')}>
          {cart}
        </Modal>
      )}
      {modal === 'explore' && (
        <Explore
          me={me}
          api={api}
          Photo={Photo}
          busy={busy}
          send={send}
          close={() => open('')}
          onSave={(favourites) => setMe((m) => ({ ...m, profile: { ...m.profile, favourites } }))}
        />
      )}
      {modal === 'tracking' && delivery && (
        <Delivery order={delivery} close={() => open('orders')} />
      )}
      {modal === 'orders' && (
        <Modal title="Your orders" close={() => open('')}>
          {me.orders.length ? (
            me.orders.map((o) => (
              <Order key={o.order_id} order={o} cancel={cancel} track={track} reorder={reorder} />
            ))
          ) : (
            <p>No orders yet. Confirm your first meal with Genie to track it here.</p>
          )}
        </Modal>
      )}
      {modal === 'profile' && (
        <Profile
          mode="profile"
          me={me}
          close={() => open('')}
          save={saveProfile}
          logout={logout}
          pending={busy}
        />
      )}
      {error && (
        <button className="toast" role="alert" onClick={() => setError('')}>
          {error}
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
