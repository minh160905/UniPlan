import { useState } from 'react';
import type { TrashEntry, TrashPreview } from '@uniplan/contracts';
import { api, errorMessage } from '../../client';
import { useApiMutation, useApiQuery } from '../../lib/queries';
import { confirmDialog } from '../../ui/ConfirmDialog';

const labels = { semesters: 'Học kỳ', subjects: 'Môn', deadlines: 'Deadline', events: 'Sự kiện' };

export function TrashPanel() {
  const list = useApiQuery<TrashEntry[]>('/trash');
  const mutation = useApiMutation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  async function restore(entry: TrashEntry) {
    setBusy(true);
    setMessage(undefined);
    try {
      const path = '/trash/' + entry.id;
      const preview = await api<TrashPreview>(path + '/preview');
      if (!(await confirmDialog({ title: `Khôi phục “${entry.title}”?`, body: preview.details.join('\n'), confirmLabel: 'Khôi phục' }))) return;
      await mutation.mutateAsync({ path: path + '/restore', options: { method: 'POST', data: { planHash: preview.planHash } } });
      setMessage({ text: `Đã khôi phục “${entry.title}”.` });
    } catch (error) { setMessage({ text: errorMessage(error), error: true }); }
    finally { setBusy(false); }
  }
  async function discard(entry: TrashEntry) {
    if (!(await confirmDialog({ title: `Xóa vĩnh viễn “${entry.title}”?`, body: 'Sau khi xóa, mục này không thể khôi phục.', confirmLabel: 'Xóa vĩnh viễn', danger: true }))) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await mutation.mutateAsync({ path: '/trash/' + entry.id, options: { method: 'DELETE' } });
      setMessage({ text: `Đã xóa vĩnh viễn “${entry.title}”.` });
    } catch (error) { setMessage({ text: errorMessage(error), error: true }); }
    finally { setBusy(false); }
  }
  return <section className="panel data-panel">
    <h3>Thùng rác</h3>
    {list.error && <p role="alert">{list.error}</p>}
    {list.data?.length === 0 && <p>Thùng rác trống.</p>}
    {list.data?.map(entry => <div key={entry.id} className="record-actions flex items-center gap-2 flex-wrap">
      <div>
        <strong>{labels[entry.kind]} · {entry.title}</strong>
        {(entry.kind === 'semesters' || entry.kind === 'subjects') &&
          <p>{entry.counts.subjects} môn · {entry.counts.classSlots} lịch tuần · {entry.counts.deadlines} deadline · {entry.counts.events} sự kiện</p>}
      </div>
      <button className="secondary-btn" disabled={busy} onClick={() => restore(entry)}>Khôi phục</button>
      <button className="secondary-btn destructive" disabled={busy} onClick={() => discard(entry)}>Xóa vĩnh viễn</button>
    </div>)}
    {message && <p role={message.error ? 'alert' : 'status'}>{message.text}</p>}
  </section>;
}
