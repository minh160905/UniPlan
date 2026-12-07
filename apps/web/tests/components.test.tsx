// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import type { DeadlineDetail, Profile, Semester } from '@uniplan/contracts';
import { Modal, RecordEditor } from '../src/Editors';
import { DeadlineDetails } from '../src/Pages';
import { CurrentUser } from '../src/app/session';
import { createQueryClient, resourceKey, sessionKey } from '../src/lib/query-cache';
import { clearSessionToken } from '../src/client';

const profile: Profile = { id: 1, name: 'Người thử', email: 'component@example.test', program: '', theme: 'light', reminderDays: 3, notificationsEnabled: true };
const term: Semester = { id: 1, version: 1, name: 'Học kỳ thử', start: '2026-01-01', end: '2027-12-31', state: 'current', subjectCount: 1, deadlineCount: 1, completedCount: 0 };
const clients: ReturnType<typeof createQueryClient>[] = [];
function host(element: ReactNode) {
  const client = createQueryClient(); clients.push(client);
  client.setQueryData(sessionKey, profile);
  const wrap = (child: ReactNode) => <QueryClientProvider client={client}><CurrentUser user={profile}>{child}</CurrentUser></QueryClientProvider>;
  return { ...render(wrap(element)), client, wrap };
}
beforeEach(() => clearSessionToken());
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

test('modal keeps keyboard focus inside and returns to the opener after Escape', async () => {
  const user = userEvent.setup();
  const opener = document.createElement('button'); opener.textContent = 'Mở'; document.body.append(opener); opener.focus();
  const close = vi.fn();
  const view = render(<Modal title="Kiểm tra bàn phím" onClose={close}><button>Cuối</button></Modal>);
  const first = screen.getByRole('button', { name: 'Đóng' }), last = screen.getByRole('button', { name: 'Cuối' });
  last.focus(); await user.tab(); expect(document.activeElement).toBe(first);
  await user.tab({ shift: true }); expect(document.activeElement).toBe(last);
  await user.keyboard('{Escape}'); expect(close).toHaveBeenCalledOnce();
  view.unmount(); expect(document.activeElement).toBe(opener); opener.remove();
});

test('record editor retains draft on server conflict, maps field errors and resubmits successfully', async () => {
  const user = userEvent.setup(), saved = vi.fn();
  let fail = true;
  const payloads: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/auth/csrf')) return Response.json({ token: 'a'.repeat(64) });
    payloads.push(JSON.parse(String(options?.body)));
    return fail ? Response.json({ message: 'Học kỳ đã tồn tại.', fieldErrors: { name: ['Hãy chọn tên khác.'] } }, { status: 409 }) : Response.json({ ...term, name: 'Học kỳ mới' });
  }));
  host(<RecordEditor editor={{ type: 'semesters' }} term={term} terms={[term]} subjects={[]} user={profile} onClose={() => {}} onSaved={saved} onSeriesSaved={() => {}} />);
  await user.type(screen.getByLabelText('Tên học kỳ'), 'Học kỳ trùng');
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await screen.findByText('Học kỳ đã tồn tại.');
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('Học kỳ trùng');
  expect(screen.getByText('Hãy chọn tên khác.')).toBeTruthy();
  fail = false;
  await user.clear(screen.getByRole('textbox')); await user.type(screen.getByRole('textbox'), 'Học kỳ mới');
  await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
  await waitFor(() => expect(saved).toHaveBeenCalledOnce());
  expect(payloads).toHaveLength(2);
  expect(Object.keys(payloads[1] as object)).toEqual(['name', 'start', 'end', 'state']);
});

const initial: DeadlineDetail = { id: 1, version: 1, semesterId: 1, subjectId: 'web', title: 'Bài thử', description: '', type: 'project', dueAt: '2026-12-31T16:59:00Z', due: '2026-12-31T23:59', priority: 'medium', progress: 0, estimatedHours: 1, reminderDays: 3, resourceUrl: null, completedAt: null, status: 'pending', onTime: null, subjectName: 'Web', subjectCode: 'WEB', color: '#6366f1', score: 1, checklist: [{ text: 'Bước một', done: false }, { text: 'Bước hai', done: false }] };
test('background detail refetch preserves dirty checklist and saving resets to server progress', async () => {
  const user = userEvent.setup(); let current = structuredClone(initial); let reads = 0;
  vi.stubGlobal('fetch', vi.fn(async (path: string, options?: RequestInit) => {
    if (path.endsWith('/auth/csrf')) return Response.json({ token: 'a'.repeat(64) });
    if (options?.method === 'PUT') {
      current = { ...current, checklist: JSON.parse(String(options.body)).checklist, progress: 50, status: 'in_progress' };
    } else reads++;
    return Response.json(current);
  }));
  const { client } = host(<DeadlineDetails id={1} onClose={() => {}} onAdd={() => {}} onDelete={async () => false} onStatus={async () => {}} onChanged={() => {}} />);
  const first = await screen.findByRole('checkbox', { name: 'Bước một' }); await user.click(first);
  await client.invalidateQueries({ queryKey: resourceKey(1, '/deadlines/1') });
  expect(reads).toBeGreaterThanOrEqual(2);
  expect((screen.getByRole('checkbox', { name: 'Bước một' }) as HTMLInputElement).checked).toBe(true);
  await user.click(screen.getByRole('button', { name: 'Lưu checklist' }));
  await screen.findByText('Tiến độ 50%');
  await waitFor(() => expect((screen.getByRole('button', { name: 'Lưu checklist' }) as HTMLButtonElement).disabled).toBe(true));
});
