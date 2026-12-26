import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { z } from 'zod'

export const centers = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
}
export const diet = z.enum(['veg', 'jain', 'eggetarian', 'nonveg'])
export const allergens = z.enum([
  'peanut',
  'soy',
  'tree_nut',
  'gluten',
  'dairy',
  'egg',
  'shellfish',
])
export const profileSchema = z
  .object({
    city: z.enum(Object.keys(centers)),
    diet,
    allergens: z.array(allergens).max(7).default([]),
    budget: z.number().int().positive().max(100000).default(500),
    displayName: z.string().trim().max(40).optional(),
    saved: z
      .array(
        z
          .object({
            label: z.enum(['Home', 'Work']),
            city: z.enum(Object.keys(centers)),
            address: z.string().trim().min(1).max(180),
            lat: z.number().min(-90).max(90).optional(),
            lng: z.number().min(-180).max(180).optional(),
          })
          .refine((a) => (a.lat === undefined) === (a.lng === undefined)),
      )
      .max(2)
      .optional(),
    favourites: z
      .array(z.string().regex(/^(D\d{4}|R\d{3})$/))
      .max(250)
      .optional(),
    rememberSince: z.number().int().nonnegative().optional(),
    address: z.string().trim().min(1).max(180).default('City centre'),
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((p) => (p.lat === undefined) === (p.lng === undefined), 'Supply both coordinates.')
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export const opaque = () => randomBytes(32).toString('hex')
export const hash = (value) => createHash('sha256').update(value).digest('hex')
const path = process.env.DB_PATH || '.local/twiggy.sqlite'
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
export const db = new DatabaseSync(path)
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY,email TEXT UNIQUE,password TEXT,profile TEXT NOT NULL, revision INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(
 digest TEXT PRIMARY KEY, user_id INTEGER REFERENCES users ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cart_limits(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE, rules TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cart(
 user_id INTEGER REFERENCES users ON DELETE CASCADE,dish_id TEXT,quantity INTEGER CHECK(quantity BETWEEN 1 AND 50),
 PRIMARY KEY(user_id,dish_id));
CREATE TABLE IF NOT EXISTS confirmations(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,digest TEXT,revision INTEGER,expires INTEGER,second INTEGER);
CREATE TABLE IF NOT EXISTS invites(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,digest TEXT UNIQUE,expires INTEGER);
CREATE TABLE IF NOT EXISTS contributions(
 host INTEGER REFERENCES users ON DELETE CASCADE,guest INTEGER REFERENCES users ON DELETE CASCADE,
 dish TEXT, qty INTEGER CHECK(qty>0), PRIMARY KEY(host,guest,dish));
CREATE TABLE IF NOT EXISTS cart_undo(
 user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE,revision INTEGER,snapshot TEXT);
CREATE TABLE IF NOT EXISTS orders(
 id TEXT PRIMARY KEY,user_id INTEGER REFERENCES users ON DELETE CASCADE,created INTEGER,snapshot TEXT,cancelled INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS order_history ON orders(user_id,created DESC);
`)
export const one = (sql, ...args) => db.prepare(sql).get(...args)
export const all = (sql, ...args) => db.prepare(sql).all(...args)
export const run = (sql, ...args) => db.prepare(sql).run(...args)
export function atomic(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function user(id) {
  const row = one('SELECT id,email,profile,revision FROM users WHERE id=?', id)
  if (!row) throw new Problem('Sign in again.', 401)
  return { ...row, profile: JSON.parse(row.profile) }
}
export function invalidate(id) {
  run('UPDATE users SET revision=revision+1 WHERE id=?', id)
  run('DELETE FROM confirmations WHERE user_id=?', id)
}
export function createUser(profile, email = null, password = null) {
  if (email && one('SELECT id FROM users WHERE email=?', email))
    throw new Problem('Email already registered.', 409)
  return run(
    'INSERT INTO users(profile,email,password) VALUES(?,?,?)',
    JSON.stringify(profile),
    email,
    password,
  ).lastInsertRowid
}
const derive = (value, salt) =>
  promisify(scrypt)(value, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
export async function signup(email, password, profile) {
  const salt = opaque()
  const key = await derive(password, salt)
  return createUser(profile, email, salt + '.' + key.toString('hex'))
}
export async function login(email, password) {
  const row = one('SELECT id,password FROM users WHERE email=?', email)
  const [salt, digest] = row?.password.split('.') ?? [opaque()]
  const key = await derive(password, salt)
  if (!digest || !timingSafeEqual(key, Buffer.from(digest, 'hex')))
    throw new Problem('Email or password is incorrect.', 401)
  return row.id
}
export function issue(id) {
  const token = opaque()
  run('INSERT INTO sessions VALUES(?,?,?)', hash(token), id, Date.now() + 86400000)
  return token
}
export function authenticate(req, res, next) {
  const token = req.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1]
  const session =
    token &&
    one('SELECT user_id FROM sessions WHERE digest=? AND expires>?', hash(token), Date.now())
  if (!session)
    return res
      .status(401)
      .set('WWW-Authenticate', 'Bearer')
      .json({ error: 'A valid bearer token is required.' })
  req.uid = session.user_id
  req.token = token
  next()
}
export function cleanup() {
  run('DELETE FROM sessions WHERE expires<=?', Date.now())
  run('DELETE FROM invites WHERE expires<=?', Date.now())
  run(
    'DELETE FROM users WHERE email IS NULL AND NOT EXISTS(SELECT 1 FROM sessions WHERE user_id=users.id)',
  )
}
