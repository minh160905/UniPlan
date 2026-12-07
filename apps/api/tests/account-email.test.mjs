import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { start } from './http.mjs';

test('registration verifies an address, password reset is single-use and email change verifies its destination', async () => {
  const messages = [];
  const app = await start(undefined, { accountMail: { origin: 'https://example.test', send: async message => { messages.push(message); } } });
  const a = app.client(), other = app.client();
  const readMail = async (index, to) => {
    await vi.waitFor(() => assert.ok(messages[index]));
    assert.equal(messages[index].to, to);
    const link = messages[index].text.match(/https:\/\/example\.test\/[^\s]+/)[0];
    assert.equal(new URL(link).search, '');
    return new URLSearchParams(new URL(link).hash.slice(1)).get('token');
  };
  try {
    const credentials = { name: 'User', email: 'first@example.test', password: 'First-password!' };
    const created = await a('/auth/register', 'POST', credentials);
    assert.equal(created.status, 201);
    assert.deepEqual((await a('/users/me/email')).body, { enabled: true, verified: false });
    assert.equal((await other('/auth/request-reset', 'POST', { email: credentials.email })).status, 202);
    const confirm = await readMail(0, credentials.email);
    assert.equal((await other('/auth/confirm-email', 'POST', { token: confirm })).status, 204);
    assert.equal((await other('/auth/confirm-email', 'POST', { token: confirm })).status, 400);
    assert.equal((await a('/users/me/email')).body.verified, true);
    const eligible = await other('/auth/request-reset', 'POST', { email: credentials.email });
    const unknown = await other('/auth/request-reset', 'POST', { email: 'missing@example.test' });
    assert.equal(eligible.status, 202);
    assert.deepEqual(eligible.body, unknown.body);
    const reset = await readMail(1, credentials.email);
    const stored = await app.db.get("SELECT token_hash FROM account_tokens WHERE purpose='reset'");
    assert.notEqual(stored.token_hash, reset);
    assert.equal((await other('/auth/reset-password', 'POST', { token: reset, newPassword: 'New-password!' })).status, 204);
    assert.equal((await other('/auth/reset-password', 'POST', { token: reset, newPassword: 'Replay-password!' })).status, 400);
    assert.equal((await a('/users/me')).status, 401);
    assert.equal((await a('/auth/login', 'POST', credentials)).status, 401);
    const nextPassword = 'New-password!';
    assert.equal((await a('/auth/login', 'POST', { ...credentials, password: nextPassword })).status, 200);
    assert.equal((await a('/users/me', 'PATCH', { email: 'second@example.test' })).body.code, 'EMAIL_VERIFICATION_REQUIRED');
    assert.equal((await a('/users/me/email/change', 'POST', { email: 'second@example.test', currentPassword: 'wrong' })).status, 403);
    assert.equal((await a('/users/me/email/change', 'POST', { email: 'second@example.test', currentPassword: nextPassword })).status, 204);
    assert.equal((await a('/users/me')).body.email, credentials.email);
    const change = await readMail(2, 'second@example.test');
    assert.equal((await other('/auth/confirm-email', 'POST', { token: change })).status, 204);
    assert.equal((await a('/users/me')).status, 401);
    assert.equal((await a('/auth/login', 'POST', { ...credentials, password: nextPassword })).status, 401);
    assert.equal((await a('/auth/login', 'POST', { email: 'second@example.test', password: nextPassword })).status, 200);
    assert.equal((await a('/users/me/email')).body.verified, true);
  } finally { await app.close(); }
});
