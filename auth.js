import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const roles = new Set(['admin', 'employee', 'customer']);
const COOKIE = 'market_day_session';
const SESSION_TTL = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW = 15 * 60 * 1000;
const MAX_ATTEMPTS = 12;
const MAX_HASHES = 4;
const MAX_SESSIONS = 1000;
const MAX_IP_BUCKETS = 1000;
const AUTH_PARAMS = { N: 16384, r: 8, p: 1 };
const ZERO_SALT = Buffer.alloc(16);
const ZERO_HASH = Buffer.alloc(64);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function normalized(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function isPassword(value) {
  return typeof value === 'string' && value.length >= 12 && value.length <= 128;
}

function publicAccount({ id, username, role }) {
  return { id, username, role };
}

function tokenFrom(req) {
  const header = req?.headers?.cookie;
  if (typeof header !== 'string') return null;
  const matches = header.split(';').map(x => x.trim()).filter(x => x.startsWith(COOKIE + '='));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(COOKIE.length + 1);
  return /^[\da-f]{64}$/.test(token) ? token : null;
}

function cookie(token, age, req) {
  const secure = req?.socket?.encrypted ? '; Secure' : '';
  return COOKIE + '=' + (token ?? '') + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + age + secure;
}

export function createAuth({ file = resolve('data/demo.json.users.json'), clock = Date.now } = {}) {
  const sessions = new Map();
  const attempts = new Map();
  let activeHashes = 0;

  function loadUsers() {
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (!Array.isArray(parsed)) throw new Error('Invalid accounts file.');
      return parsed;
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  }

  async function digest(password, salt) {
    if (activeHashes >= MAX_HASHES) fail(429, 'Too many requests. Try again shortly.');
    activeHashes += 1;
    try {
      return await derive(password, salt, 64, AUTH_PARAMS);
    } finally {
      activeHashes -= 1;
    }
  }

  function reserveAttempt(req, now) {
    // Use the socket address, not a client-controlled forwarding header.
    const ip = req?.socket?.remoteAddress ?? 'local';
    for (const [key, slot] of attempts) if (slot.expires <= now) attempts.delete(key);
    let slot = attempts.get(ip);
    if (!slot) {
      if (attempts.size >= MAX_IP_BUCKETS) fail(429, 'Too many sign-in attempts. Try again later.');
      slot = { count: 0, expires: now + LOGIN_WINDOW };
      attempts.set(ip, slot);
    }
    if (slot.count >= MAX_ATTEMPTS) fail(429, 'Too many sign-in attempts. Try again later.');
    slot.count += 1;
  }

  async function register({ username, password, role } = {}) {
    username = normalized(username);
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
      fail(400, 'Use 3–32 letters, numbers, dots, underscores or hyphens for the username. Start with a letter or number.');
    }
    if (!isPassword(password)) fail(400, 'Use a password of 12–128 characters.');
    if (!roles.has(role)) fail(400, 'Unknown account role.');
    const salt = randomBytes(16);
    const hash = await digest(password, salt);
    const row = { id: randomUUID(), username, role, salt: salt.toString('hex'), hash: hash.toString('hex') };
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    const lock = file + '.lock';
    let fd;
    try {
      fd = openSync(lock, 'wx', 0o600);
    } catch (error) {
      if (error.code === 'EEXIST') fail(503, 'Another account change is in progress. Try again shortly.');
      throw error;
    }
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      const users = loadUsers();
      if (users.some(user => user.username === username)) fail(409, 'That username is unavailable.');
      writeFileSync(temporary, JSON.stringify([...users, row], null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(temporary, file);
      return publicAccount(row);
    } finally {
      try {
        rmSync(temporary, { force: true });
      } finally {
        closeSync(fd);
        rmSync(lock, { force: true });
      }
    }
  }

  async function login({ username, password, role } = {}, req) {
    const now = clock();
    reserveAttempt(req, now);
    const name = normalized(username);
    const validPassword = isPassword(password);
    const account = validPassword && /^[a-z0-9][a-z0-9._-]{2,31}$/.test(name) && roles.has(role)
      ? loadUsers().find(user => user.username === name && user.role === role)
      : null;
    const expected = account ? Buffer.from(account.hash, 'hex') : ZERO_HASH;
    const actual = await digest(validPassword ? password : 'invalid attempted password', account ? Buffer.from(account.salt, 'hex') : ZERO_SALT);
    const matches = expected.length === actual.length && timingSafeEqual(actual, expected);
    if (!account || !matches) fail(401, 'Incorrect username or password for this sign-in.');
    for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
    const previous = tokenFrom(req);
    if (previous) sessions.delete(previous);
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = randomBytes(32).toString('hex');
    const user = publicAccount(account);
    sessions.set(token, { user, expires: clock() + SESSION_TTL });
    return { user, cookie: cookie(token, SESSION_TTL / 1000, req) };
  }

  function current(req) {
    const key = tokenFrom(req), session = key ? sessions.get(key) : null;
    if (!session) return null;
    if (session.expires <= clock()) {
      sessions.delete(key);
      return null;
    }
    return publicAccount(session.user);
  }

  function logout(req) {
    const key = tokenFrom(req);
    if (key) sessions.delete(key);
    return cookie(null, 0, req);
  }

  return { register, login, current, logout };
}
