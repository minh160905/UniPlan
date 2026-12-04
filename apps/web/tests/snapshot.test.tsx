// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { SnapshotRestore } from '../src/features/profile/SnapshotRestore';
import { CurrentUser } from '../src/app/session';
import { createQueryClient, sessionKey } from '../src/lib/query-cache';
import { clearSessionToken } from '../src/client';
import type { Profile, SnapshotPreview } from '@uniplan/contracts';
const profile: Profile = { id: 1, name: 'Restore', email: 'restore@example.test', program: '', theme: 'light', reminderDays: 3, notificationsEnabled: true };
const preview: SnapshotPreview = { previewToken: 'a'.repeat(64), exportedAt: '2026-12-04T00:00:00Z', expiresAt: '2026-12-04T00:10:00Z', counts: { semesters: 1, subjects: 1, classSlots: 1, deadlines: 2, checklistItems: 3, events: 1 }, semesters: [{ sourceId: 1, sourceName: 'Học kỳ', name: 'Học kỳ (nhập 2)', state: 'upcoming' }], warnings: ['Đổi tên học kỳ để tránh trùng.'] };
const clients: ReturnType<typeof createQueryClient>[] = [];
function host() {
  const client = createQueryClient(); clients.push(client); client.setQueryData(sessionKey, profile);
  render(<QueryClientProvider client={client}><CurrentUser user={profile}><SnapshotRestore /></CurrentUser></QueryClientProvider>);
}
function file(contents: string, name = 'uniplan.json') {
  const chosen = new File([contents], name, { type: 'application/json' });
  Object.defineProperty(chosen, 'text', { value: async () => contents });
  return chosen;
}
beforeEach(() => clearSessionToken());
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
test('snapshot UI requires preview and confirmation, displays the exact plan and sends its token only after acceptance', async () => {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
    const body = options?.body ? JSON.parse(String(options.body)) : null;
    calls.push({ path, body });
    return Response.json(path.endsWith('/csrf') ? { token: 'b'.repeat(64) } : path.endsWith('/preview') ? preview : options?.method === 'POST' ? { id: 'receipt', counts: preview.counts, exportedAt: preview.exportedAt, importedAt: preview.exportedAt } : []);
  }));
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const user = userEvent.setup(); host();
  expect(screen.queryByRole('button', { name: 'Xác nhận phục hồi' })).toBeNull();
  await user.upload(screen.getByLabelText('Bản sao lưu JSON UniPlan'), file('{"version":1}'));
  await user.click(screen.getByRole('button', { name: 'Xem trước phục hồi' }));
  await screen.findByText('Học kỳ (nhập 2)');
  expect(screen.getByText('Sắp tới')).toBeTruthy();
  expect(screen.getByText('Đổi tên học kỳ để tránh trùng.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Xác nhận phục hồi' }));
  expect(calls.filter(call => call.path === '/api/imports/snapshot')).toHaveLength(0);
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole('button', { name: 'Xác nhận phục hồi' }));
  await screen.findByText('Đã phục hồi 1 học kỳ, 1 môn học và 2 deadline.');
  expect(calls.find(call => call.path === '/api/imports/snapshot')?.body).toEqual({ snapshot: { version: 1 }, previewToken: preview.previewToken });
  expect(screen.queryByRole('button', { name: 'Xác nhận phục hồi' })).toBeNull();
});
test('switching to an invalid/null/oversized file clears the previous valid preview and never restores it', async () => {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => Response.json(path.endsWith('/csrf') ? { token: 'b'.repeat(64) } : path.endsWith('/preview') ? preview : [])));
  const user = userEvent.setup(); host();
  const input = screen.getByLabelText('Bản sao lưu JSON UniPlan');
  await user.upload(input, file('{"version":1}'));
  await user.click(screen.getByRole('button', { name: 'Xem trước phục hồi' }));
  await screen.findByRole('button', { name: 'Xác nhận phục hồi' });
  await user.upload(input, file('{', 'bad.json'));
  await screen.findByText('Tệp JSON không hợp lệ.');
  expect(screen.queryByRole('button', { name: 'Xác nhận phục hồi' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Xem trước phục hồi' }) as HTMLButtonElement).disabled).toBe(true);
  await user.upload(input, file('null', 'null.json'));
  await screen.findByText('Tệp không phải bản sao lưu JSON UniPlan.');
  const huge = file('{}', 'huge.json'); Object.defineProperty(huge, 'size', { value: 5 * 1024 * 1024 + 1 });
  await user.upload(input, huge);
  await screen.findByText('Tệp sao lưu vượt quá 5 MB.');
});
test('expired or changed previews require a new preview and retain the selected snapshot for retry', async () => {
  let stale = false;
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/csrf')) return Response.json({ token: 'b'.repeat(64) });
    if (path.endsWith('/preview')) return Response.json(preview);
    if (options?.method === 'POST') { stale = true; return Response.json({ code: 'SNAPSHOT_PREVIEW_STALE', message: 'Vui lòng xem trước lại.' }, { status: 409 }); }
    return Response.json([]);
  }));
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const user = userEvent.setup(); host();
  await user.upload(screen.getByLabelText('Bản sao lưu JSON UniPlan'), file('{"version":1}'));
  await user.click(screen.getByRole('button', { name: 'Xem trước phục hồi' }));
  await user.click(await screen.findByRole('button', { name: 'Xác nhận phục hồi' }));
  await screen.findByText('Vui lòng xem trước lại.');
  expect(stale).toBe(true); expect(screen.queryByRole('button', { name: 'Xác nhận phục hồi' })).toBeNull();
  await waitFor(() => expect((screen.getByRole('button', { name: 'Xem trước phục hồi' }) as HTMLButtonElement).disabled).toBe(false));
});
