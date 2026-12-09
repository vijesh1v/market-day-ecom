import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createAuth } from './auth.js';

const request = (cookie, remoteAddress = '127.0.0.1') => ({
  headers: cookie ? { cookie: cookie.split(';')[0] } : {},
  socket: { remoteAddress },
});
const demo = { username: 'DEMO.Manager', password: 'A passphrase only for tests', role: 'admin' };
const rejects = (fn, status) => assert.rejects(fn, error => error.status === status);

async function fixture(t) {
  const directory = await mkdtemp(join(tmpdir(), 'market-day-auth-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'accounts.json');
  let now = 0;
  return { auth: createAuth({ file, clock: () => now }), file, advance: ms => { now += ms; } };
}

test('new installs have no default accounts; credentials persist as salted hashes', async t => {
  const { auth, file } = await fixture(t);
  await rejects(() => auth.login(demo, request()), 401);
  const safe = await auth.register(demo);
  assert.equal(safe.username, 'demo.manager');
  assert.equal(safe.role, 'admin');
  assert.deepEqual(Object.keys(safe).sort(), ['id', 'role', 'username']);
  await rejects(() => auth.register({ ...demo, username: 'demo.manager' }), 409);
  const disk = await readFile(file, 'utf8');
  const stored = JSON.parse(disk)[0];
  assert.ok(!disk.includes(demo.password));
  assert.match(stored.salt, /^[0-9a-f]{32}$/);
  assert.match(stored.hash, /^[0-9a-f]{128}$/);
  const reopened = createAuth({ file });
  const { user } = await reopened.login(demo, request());
  assert.deepEqual(user, safe);
});

test('role must match and session cookie is private, expirable and revocable', async t => {
  const { auth, advance } = await fixture(t);
  await auth.register(demo);
  await rejects(() => auth.login({ ...demo, role: 'employee' }, request()), 401);
  const first = await auth.login(demo, request());
  assert.match(first.cookie, /^market_day_session=[0-9a-f]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800$/);
  const req = request(first.cookie);
  assert.deepEqual(auth.current(req), first.user);
  const second = await auth.login(demo, req);
  assert.equal(auth.current(req), null);
  assert.notEqual(second.cookie, first.cookie);
  const secondReq = request(second.cookie);
  advance(8 * 60 * 60 * 1000);
  assert.equal(auth.current(secondReq), null);
  const third = await auth.login(demo, request());
  const thirdReq = request(third.cookie);
  assert.deepEqual(auth.current(thirdReq), third.user);
  assert.match(auth.logout(thirdReq), /Max-Age=0/);
  assert.equal(auth.current(thirdReq), null);
});

test('sign-in attempts are limited by socket address and reset after the window', async t => {
  const { auth, advance } = await fixture(t);
  await auth.register(demo);
  for (let i = 0; i < 12; i++) {
    await rejects(() => auth.login({ ...demo, password: 'Incorrect test password' }, request()), 401);
  }
  await rejects(() => auth.login(demo, request()), 429);
  assert.equal((await auth.login(demo, request(null, '::1'))).user.role, 'admin');
  advance(15 * 60 * 1000);
  assert.equal((await auth.login(demo, request())).user.role, 'admin');
});
