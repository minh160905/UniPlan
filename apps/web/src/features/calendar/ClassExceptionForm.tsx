import { useState, type FormEvent } from 'react';
import type { CalendarClass, ClassExceptionChange } from '@uniplan/contracts';
import { errorMessage, RequestError } from '../../client';
import { useApiMutation } from '../../lib/queries';
import { confirmDialog } from '../../ui/ConfirmDialog';

export function ClassExceptionForm({ item, onSaved }: { item: CalendarClass; onSaved: () => void }) {
  const [action, setAction] = useState<'cancel' | 'move' | 'makeup' | 'reset'>(item.exception?.action ?? 'move');
  const [date, setDate] = useState(item.start.slice(0, 10));
  const [start, setStart] = useState(item.start.slice(11, 16));
  const [end, setEnd] = useState(item.end.slice(11, 16));
  const [location, setLocation] = useState(item.location);
  const [error, setError] = useState('');
  const mutation = useApiMutation();
  const replacement = action === 'move' || action === 'makeup';
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const change: ClassExceptionChange | null = action === 'reset' ? null
      : action === 'cancel' ? { action } : { action, date, start, end, location };
    const send = (allowConflict: boolean) => mutation.mutateAsync({
      path: '/class-exceptions/' + encodeURIComponent(item.subjectId),
      options: {
        method: 'PUT',
        version: item.subjectVersion,
        data: { originalDate: item.originalDate, slotStart: item.slotStart, change, allowConflict },
      },
    });
    try {
      try { await send(false); }
      catch (err) {
        if (!(err instanceof RequestError) || err.code !== 'CLASS_TIME_CONFLICT') throw err;
        if (!(await confirmDialog({ title: 'Trùng giờ, vẫn lưu?', body: err.message, confirmLabel: 'Vẫn lưu' }))) return;
        await send(true);
      }
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={save}>
      <p>Buổi gốc: {item.originalDate} · {item.slotStart}</p>
      <fieldset disabled={saving} className="form-grid col-span-full border-0 p-0">
        <label>
          Thay đổi cho buổi này
          <select value={action} onChange={event => setAction(event.target.value as typeof action)}>
            <option value="move">Đổi giờ hoặc phòng</option>
            <option value="cancel">Nghỉ buổi này</option>
            <option value="makeup">Thay bằng buổi học bù</option>
            {item.exception && <option value="reset">Khôi phục lịch gốc</option>}
          </select>
        </label>
        {replacement && <>
          <label>Ngày học <input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>Bắt đầu <input type="time" required value={start} onChange={event => setStart(event.target.value)} /></label>
          <label>Kết thúc <input type="time" required value={end} onChange={event => setEnd(event.target.value)} /></label>
          <label>Địa điểm <input maxLength={250} value={location} onChange={event => setLocation(event.target.value)} /></label>
        </>}
      </fieldset>
      {error && <p role="alert" className="form-error col-span-full">{error}</p>}
      <button type="submit" className="primary-btn" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu thay đổi buổi này'}</button>
    </form>
  );
}
