process.env.DB_PATH = ':memory:'
const { app } = await import('../server/app.js')
const { createUser, issue, profileSchema } = await import('../server/db.js')
export const server = app.listen(0, '127.0.0.1')
await new Promise((resolve) => server.once('listening', resolve))
export const url = 'http://127.0.0.1:' + server.address().port
export const profile = { diet: 'veg', city: 'Bengaluru', allergens: [], budget: 500 }
export async function api(path, data, token, method = data ? 'POST' : 'GET') {
  const res = await fetch(url + '/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!res.ok) throw new Error(res.status + ' ' + (await res.text()))
  return path === 'chat'
    ? (await res.text())
        .trim()
        .split('\n')
        .map((s) => JSON.parse(s))
    : res.json()
}
export async function fresh(p = {}) {
  // Seed isolated web accounts in the in-memory test database. Signup is tested separately.
  return issue(
    createUser(profileSchema.parse({ ...profile, ...p }), crypto.randomUUID() + '@example.com'),
  )
}
export const say = async (token, message) => (await api('chat', { message }, token)).at(-1)
