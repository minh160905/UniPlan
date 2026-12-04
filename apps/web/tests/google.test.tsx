// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { GoogleSignIn } from '../src/features/auth/GoogleSignIn';
import { clearSessionToken, sessionRevision } from '../src/client';
import type { Profile } from '@uniplan/contracts';
const profile: Profile = { id: 1, name: 'Google', email: 'google@example.test', program: '', theme: 'light', reminderDays: 3, notificationsEnabled: true };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => clearSessionToken());
afterEach(() => { cleanup(); delete window.google; vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('unconfigured Google is disabled and does not load third-party script', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => json({ enabled: false })));
  const success = vi.fn(); render(<GoogleSignIn onSuccess={success} />);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Tiếp tục với Google' }).hasAttribute('disabled')).toBe(true));
  expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull(); expect(success).not.toHaveBeenCalled();
});

test('Google nonce and official button send credential without session CSRF bootstrap, rotate cache epoch and finish login', async () => {
  let callback: ((response: { credential: string }) => void) | undefined;
  const initialize = vi.fn(options => { callback = options.callback; });
  window.google = { accounts: { id: { initialize, renderButton: (parent) => { parent.textContent = 'Google SDK button'; } } } };
  const calls: { path: string; init?: RequestInit }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => {
    calls.push({ path, init });
    return json(path.endsWith('/config') ? { enabled: true, clientId: 'web.apps.googleusercontent.com', nonce: 'a'.repeat(64) } : profile);
  }));
  const success = vi.fn(); render(<GoogleSignIn remember onSuccess={success} />);
  await screen.findByText('Google SDK button');
  const previousRevision = sessionRevision();
  expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'a'.repeat(64), auto_select: false }));
  await act(async () => { callback?.({ credential: 'signed-token' }); });
  expect(calls.map(call => call.path)).toEqual(['/api/auth/google/config', '/api/auth/google']);
  expect(JSON.parse(String(calls[1].init?.body))).toEqual({ credential: 'signed-token', remember: true });
  expect(success).toHaveBeenCalledWith(profile);
  expect(sessionRevision()).toBe(previousRevision + 1);
});

test('Google linking bootstraps session CSRF and uses authenticated endpoint', async () => {
  let callback: ((response: { credential: string }) => void) | undefined;
  window.google = { accounts: { id: { initialize: options => { callback = options.callback; }, renderButton: parent => { parent.textContent = 'Link Google'; } } } };
  const fetcher = vi.fn(async (path: string) => json(path.endsWith('/config') ? { enabled: true, clientId: 'web.apps.googleusercontent.com', nonce: 'a'.repeat(64) } : path.endsWith('/csrf') ? { token: 'b'.repeat(64) } : profile));
  vi.stubGlobal('fetch', fetcher);
  render(<GoogleSignIn linking onSuccess={vi.fn()} />);
  await screen.findByText('Link Google');
  await act(async () => { callback?.({ credential: 'signed-token' }); });
  expect(fetcher).toHaveBeenLastCalledWith('/api/users/me/google', expect.objectContaining({ headers: expect.objectContaining({ 'X-CSRF-Token': 'b'.repeat(64) }) }));
});

test('Google configuration errors can be retried without submitting the password form', async () => {
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(json({ enabled: false }));
  vi.stubGlobal('fetch', fetcher); render(<GoogleSignIn onSuccess={vi.fn()} />);
  const retry = await screen.findByRole('button', { name: 'Thử lại đăng nhập Google' });
  await userEvent.click(retry);
  await screen.findByText('Đăng nhập Google hiện chưa sẵn sàng.');
  expect(fetcher).toHaveBeenCalledTimes(2);
});
