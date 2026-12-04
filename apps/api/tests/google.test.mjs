import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import { afterEach, test, vi } from 'vitest';
import { OAuth2Client } from 'google-auth-library';
import { start } from './http.mjs';

const clientId = 'uniplan-tests.apps.googleusercontent.com';
const account = { name: 'Local account', email: 'local@example.test', password: 'Local-password-2026!' };
const claims = nonce => ({ iss: 'https://accounts.google.com', aud: clientId, sub: 'google-stable-sub', email: 'google@example.test', email_verified: true, nonce, name: 'Google User', exp: Math.floor(Date.now() / 1000) + 600 });
afterEach(() => vi.restoreAllMocks());
async function configured(verify) { return start(undefined, { googleClientId: clientId, googleVerifier: verify }); }

test('Google is disabled without configuration; no challenge or account is created', async () => {
  const app = await start();
  try {
    const a = app.client();
    assert.deepEqual((await a('/auth/google/config')).body, { enabled: false });
    assert.equal((await a('/auth/google', 'POST', { credential: 'test' })).status, 503);
    assert.equal((await app.db.get('SELECT count(*) AS count FROM students')).count, 0);
    assert.equal((await app.db.get('SELECT count(*) AS count FROM google_challenges')).count, 0);
  } finally { await app.close(); }
});

test('Google creates a passwordless account, renews sessions by sub, and supports CSRF/logout/remember', async () => {
  let verified;
  const app = await configured(async () => verified);
  try {
    const a = app.client();
    const config = (await a('/auth/google/config')).body;
    assert.equal(config.clientId, clientId); assert.equal(config.enabled, true);
    assert.equal((await a('/auth/google/config')).body.nonce, config.nonce);
    verified = claims(config.nonce);
    const login = await a('/auth/google', 'POST', { credential: 'verified-by-test', remember: true });
    assert.equal(login.status, 200); assert.equal(login.body.email, verified.email);
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Lax; Max-Age=2592000/);
    assert.deepEqual((await a('/users/me/auth-methods')).body, { password: false, google: true });
    assert.equal((await app.db.get('SELECT count(*) AS count FROM credentials')).count, 0);
    assert.equal((await a('/auth/csrf')).status, 200);
    assert.equal((await a('/users/me', 'PATCH', { theme: 'dark' })).status, 200);
    assert.equal((await a('/users/me/password', 'PUT', { currentPassword: 'anything', newPassword: 'Password-2026!' })).status, 409);
    const prior = (await a('/auth/csrf')).body.token;
    assert.equal((await a('/auth/logout', 'POST')).status, 204);
    assert.equal((await a('/users/me')).status, 401);
    const again = (await a('/auth/google/config')).body;
    verified = { ...claims(again.nonce), email: 'renamed-google@example.test' };
    const loggedIn = await a('/auth/google', 'POST', { credential: 'returning-google' });
    assert.equal(loggedIn.status, 200); assert.equal(loggedIn.body.id, login.body.id);
    assert.notEqual((await a('/auth/csrf')).body.token, prior);
    assert.equal((await app.db.get('SELECT count(*) AS count FROM students')).count, 1);
    assert.equal((await a('/auth/login', 'POST', { email: login.body.email, password: 'anything' })).status, 401);
  } finally { await app.close(); }
});

test('Google rejects missing/mismatched/expired/replayed challenges, invalid claims and cross-site writes', async () => {
  let verified;
  const verify = vi.fn(async () => verified);
  const app = await configured(verify);
  try {
    const a = app.client();
    assert.equal((await a('/auth/google', 'POST', { credential: 'x' })).status, 403);
    assert.equal(verify.mock.calls.length, 0);
    const config = (await a('/auth/google/config')).body;
    for (const change of [
      { aud: 'another-client' }, { iss: 'https://evil.example' }, { exp: 1 }, { email_verified: false },
      { nonce: 'a'.repeat(64) }, { sub: '' }, { email: 'invalid' }, { azp: 'another-client' },
    ]) {
      verified = { ...claims(config.nonce), ...change };
      assert.equal((await a('/auth/google', 'POST', { credential: 'x' })).status, 401);
    }
    verified = claims(config.nonce);
    assert.equal((await a('/auth/google', 'POST', { credential: 'x' }, { Origin: 'https://evil.example' })).status, 403);
    const other = app.client();
    await other('/auth/google/config');
    assert.equal((await other('/auth/google', 'POST', { credential: 'copied-token' })).status, 401);
    assert.equal((await a('/auth/google', 'POST', { credential: 'x' })).status, 200);
    // Replay the original browser challenge and ID token after successful consumption.
    const replay = await fetch(app.origin + '/api/auth/google', { method: 'POST', headers: { Origin: app.origin, Cookie: 'uniplan_google=' + config.nonce, 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: 'x' }) });
    assert.equal(replay.status, 403);
    const expired = app.client(); const config2 = (await expired('/auth/google/config')).body;
    await app.db.run('UPDATE google_challenges SET expires_at=?', '2000-01-01T00:00:00Z');
    verified = claims(config2.nonce);
    assert.equal((await expired('/auth/google', 'POST', { credential: 'expired' })).status, 403);
  } finally { await app.close(); }
});

test('Google email collisions require explicit authenticated linking; identities cannot cross accounts', async () => {
  let verified;
  const app = await configured(async () => verified);
  try {
    const local = app.client(), anonymous = app.client();
    const created = await local('/auth/register', 'POST', account);
    const config = (await anonymous('/auth/google/config')).body;
    verified = { ...claims(config.nonce), email: account.email };
    const collision = await anonymous('/auth/google', 'POST', { credential: 'x' });
    assert.equal(collision.status, 409); assert.equal(collision.body.code, 'GOOGLE_LINK_REQUIRED');
    assert.equal((await app.db.get('SELECT count(*) AS count FROM google_identities')).count, 0);
    const linkConfig = (await local('/auth/google/config')).body;
    verified = { ...claims(linkConfig.nonce), email: account.email };
    assert.equal((await local('/users/me/google', 'POST', { credential: 'x' }, { 'X-CSRF-Token': '0'.repeat(64) })).status, 403);
    assert.equal((await local('/users/me/google', 'POST', { credential: 'x' })).status, 200);
    assert.deepEqual((await local('/users/me/auth-methods')).body, { password: true, google: true });
    const loginConfig = (await anonymous('/auth/google/config')).body;
    verified = { ...claims(loginConfig.nonce), email: account.email };
    assert.equal((await anonymous('/auth/google', 'POST', { credential: 'x' })).body.id, created.body.id);
    const stranger = app.client();
    await stranger('/auth/register', 'POST', { ...account, email: 'stranger@example.test' });
    const strangerConfig = (await stranger('/auth/google/config')).body;
    verified = claims(strangerConfig.nonce);
    assert.equal((await stranger('/users/me/google', 'POST', { credential: 'x' })).status, 409);
    await local('/auth/logout', 'POST');
    assert.equal((await local('/auth/login', 'POST', account)).status, 200);
  } finally { await app.close(); }
});

test('production Google verifier validates real JWT signatures using Google certificate API boundary', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  vi.spyOn(OAuth2Client.prototype, 'getFederatedSignonCertsAsync').mockResolvedValue({ certs: { 'test-key': publicKey.export({ type: 'spki', format: 'pem' }).toString() }, format: 'PEM' });
  const app = await configured();
  try {
    const a = app.client(); const config = (await a('/auth/google/config')).body;
    function jwt(payload, bad = false) {
      const header = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url');
      const body = Buffer.from(JSON.stringify({ ...payload, iat: Math.floor(Date.now() / 1000) })).toString('base64url');
      const input = header + '.' + body;
      return input + '.' + (bad ? Buffer.from('bad-signature').toString('base64url') : createSign('RSA-SHA256').update(input).sign(privateKey).toString('base64url'));
    }
    assert.equal((await a('/auth/google', 'POST', { credential: jwt(claims(config.nonce), true) })).status, 401);
    assert.equal((await a('/auth/google', 'POST', { credential: jwt({ ...claims(config.nonce), aud: 'wrong-audience' }) })).status, 401);
    assert.equal((await a('/auth/google', 'POST', { credential: jwt(claims(config.nonce)) })).status, 200);
  } finally { await app.close(); }
});

test('a Google challenge is consumed once even when valid logins race; HTTPS challenge cookies are host-bound', async () => {
  let verified;
  const app = await configured(async () => verified);
  try {
    const a = app.client(); const config = (await a('/auth/google/config')).body;
    verified = claims(config.nonce);
    const send = () => fetch(app.origin + '/api/auth/google', { method: 'POST', headers: { Origin: app.origin, Cookie: 'uniplan_google=' + config.nonce, 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: 'x' }) });
    assert.deepEqual((await Promise.all([send(), send()])).map(r => r.status).sort(), [200, 403]);
    assert.equal((await app.db.get('SELECT count(*) AS count FROM students')).count, 1);
  } finally { await app.close(); }
  const secure = await start(undefined, { googleClientId: clientId, secureCookie: true });
  try {
    const response = await fetch(secure.origin + '/api/auth/google/config');
    assert.match(response.headers.get('set-cookie'), /^__Host-uniplan_google=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Secure/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  } finally { await secure.close(); }
});
