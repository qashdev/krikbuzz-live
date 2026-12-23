import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Router } from 'express';
import { config } from './config.js';
import { query } from './db.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = (u) => ({ id: Number(u.id), email: u.email, name: u.name, role: u.role });

const signToken = (user) =>
  jwt.sign({}, config.jwtSecret, { subject: String(user.id), expiresIn: '7d', algorithm: 'HS256' });

// The token holds only the user id. The role is read from the database on every
// request, so a forged or outdated role is never trusted.
export async function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  let userId;
  try {
    if (scheme !== 'Bearer') throw new Error('no token');
    userId = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }).sub;
  } catch {
    return res.status(401).json({ error: 'Please log in' });
  }
  const { rows } = await query('SELECT * FROM users WHERE id = $1', [userId]);
  if (!rows[0]) return res.status(401).json({ error: 'Please log in' });
  req.user = publicUser(rows[0]);
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}

// Slows password guessing: 10 failed logins per email in 15 minutes.
const failures = new Map();
const WINDOW_MS = 15 * 60_000;
const recentFailures = (email) =>
  (failures.get(email) || []).filter((time) => Date.now() - time < WINDOW_MS);
setInterval(() => {
  for (const email of failures.keys()) if (!recentFailures(email).length) failures.delete(email);
}, WINDOW_MS).unref();

// Compared against when the email is unknown, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
  const { email, password, name } = req.body ?? {};
  if (typeof email !== 'string' || !EMAIL.test(email.trim()) || email.length > 254)
    return res.status(400).json({ error: 'Enter a valid email' });
  // bcrypt ignores everything after 72 bytes, so longer passwords are refused.
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72)
    return res.status(400).json({ error: 'Password must be 8 to 72 characters' });
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 50)
    return res.status(400).json({ error: 'Name must be 1 to 50 characters' });

  // Any "role" in the request body is ignored: everyone signs up as a fan.
  const { rows } = await query(
    `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO NOTHING RETURNING *`,
    [email.trim().toLowerCase(), name.trim(), await bcrypt.hash(password, 10)],
  );
  if (!rows[0]) return res.status(409).json({ error: 'That email is already registered' });
  res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string')
    return res.status(400).json({ error: 'Email and password are required' });
  const key = email.trim().toLowerCase();
  if (recentFailures(key).length >= 10)
    return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes' });

  const { rows } = await query('SELECT * FROM users WHERE email = $1', [key]);
  const ok = await bcrypt.compare(password, rows[0]?.password_hash ?? DUMMY_HASH);
  if (!rows[0] || !ok) {
    failures.set(key, [...recentFailures(key), Date.now()]);
    return res.status(401).json({ error: 'Wrong email or password' });
  }
  failures.delete(key);
  res.json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// The only way to get an admin is through the server's own environment.
export async function seedAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  await query(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = EXCLUDED.password_hash`,
    [config.adminEmail, await bcrypt.hash(config.adminPassword, 10)],
  );
}
