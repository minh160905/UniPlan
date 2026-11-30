import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { api, labels, today, shiftDate } from './client.js';

export function Field({ label, full, children }) {
  return <label className={full ? 'full' : undefined}><span>{label}</span>{children}</label>;
}

export function Picker({ options, ...props }) {
  return <select {...props}>{Object.entries(options).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>;
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const handler = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);
  return <div className="modal-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card backend-modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal-head"><h2>{title}</h2><button className="icon-btn" type="button" onClick={onClose} aria-label="Đóng"><Icon name="x" /></button></div>
      {children}
    </section>
  </div>;
}

const definitions = {
  semesters: { name: 'học kỳ', initial: () => ({ name: '', start: today(), end: shiftDate(today(), 100), state: 'current' }) },
  subjects: { name: 'môn học', initial: (term) => ({ semesterId: term?.id ?? '', name: '', code: '', lecturer: '', location: '', color: '#6366f1', note: '', slots: [] }) },
  deadlines: { name: 'deadline', initial: (_, subjects, user) => ({ subjectId: subjects[0]?.id ?? '', title: '', type: 'assignment', dueAt: today() + 'T23:59', priority: 'medium', progress: 0, estimatedHours: 1, reminderDays: user.reminderDays, description: '', resourceUrl: '' }) },
  events: { name: 'sự kiện', initial: (_, subjects, _user, day) => ({ subjectId: subjects[0]?.id ?? '', title: '', kind: 'review', startAt: (day || today()) + 'T09:00', endAt: (day || today()) + 'T10:00', location: '' }) },
};
const reminderOptions = { 1: '1 ngày', 3: '3 ngày', 7: '7 ngày' };
const weekdays = { 1: 'Thứ Hai', 2: 'Thứ Ba', 3: 'Thứ Tư', 4: 'Thứ Năm', 5: 'Thứ Sáu', 6: 'Thứ Bảy', 7: 'Chủ Nhật' };

export function RecordEditor({ editor, onClose, onSaved, term, terms, subjects, user }) {
  const { type, item, day } = editor;
  const definition = definitions[type];
  const [form, setForm] = useState(() => ({
    ...definition.initial(term, subjects, user, day),
    ...item,
    ...(item?.due ? { dueAt: item.due } : {}),
    ...(item?.startAt ? { startAt: item.start, endAt: item.end } : {}),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const input = (key, label, config = {}) => {
    const { full, ...attrs } = config;
    return <Field label={label} full={full}><input value={form[key] ?? ''} {...attrs}
      onChange={(event) => update(key, attrs.type === 'number' ? event.target.valueAsNumber : event.target.value)} /></Field>;
  };
  const select = (key, label, options, numeric = false, disabled = false) => <Field label={label}>
    <Picker options={options} value={form[key]} disabled={disabled} onChange={(event) => update(key, numeric ? Number(event.target.value) : event.target.value)} required />
  </Field>;
  const textarea = (key, label, maxLength) => <Field label={label} full><textarea value={form[key] ?? ''} maxLength={maxLength} onChange={(event) => update(key, event.target.value)} /></Field>;
  const courseOptions = Object.fromEntries(subjects.map((course) => [course.id, `${course.code} · ${course.name}`]));
  const termOptions = Object.fromEntries(terms.map((semester) => [semester.id, semester.name]));
  const needsCourse = ['deadlines', 'events'].includes(type) && !subjects.length;
  const needsTerm = type === 'subjects' && !terms.length;
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    const fields = Object.keys(definition.initial(term, subjects, user, day));
    const data = Object.fromEntries(fields.map((key) => [key, form[key]]));
    try {
      const saved = await api('/' + type + (item ? '/' + item.id : ''), { method: item ? 'PATCH' : 'POST', data });
      onSaved(saved, type);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <Modal title={(item ? 'Sửa ' : 'Thêm ') + definition.name} onClose={onClose}>
    {needsCourse || needsTerm ? <p className="form-message">{needsCourse ? 'Hãy tạo môn học trong học kỳ để tiếp tục.' : 'Hãy tạo một học kỳ để thêm môn học.'}</p> :
      <form onSubmit={submit}>
        <div className="form-grid">
          {type === 'semesters' && <>
            {input('name', 'Tên học kỳ', { full: true, required: true, maxLength: 120, autoFocus: true })}
            {input('start', 'Bắt đầu', { type: 'date', required: true })}
            {input('end', 'Kết thúc', { type: 'date', required: true })}
            {select('state', 'Trạng thái', labels.state)}
          </>}
          {type === 'subjects' && <>
            {input('name', 'Tên môn học', { full: true, required: true, maxLength: 120, autoFocus: true })}
            {select('semesterId', 'Học kỳ', termOptions, true, Boolean(item))}
            {input('code', 'Mã môn', { required: true, maxLength: 40 })}
            {input('lecturer', 'Giảng viên', { maxLength: 120 })}
            {input('location', 'Phòng học hoặc địa chỉ lớp', { maxLength: 250 })}
            {input('color', 'Màu môn học', { type: 'color', required: true })}
            {textarea('note', 'Ghi chú', 2000)}
          </>}
          {type === 'deadlines' && <>
            {input('title', 'Tiêu đề', { full: true, required: true, maxLength: 200, autoFocus: true })}
            {select('subjectId', 'Môn học', courseOptions)}
            {select('type', 'Loại công việc', labels.type)}
            {input('dueAt', 'Hạn nộp (UTC+7)', { type: 'datetime-local', required: true })}
            {select('priority', 'Mức ưu tiên', labels.priority)}
            {input('estimatedHours', 'Số giờ dự kiến', { type: 'number', min: 0.25, max: 500, step: 0.25, required: true })}
            {select('reminderDays', 'Nhắc trước', reminderOptions, true)}
            {input('progress', 'Tiến độ (%)', { type: 'number', min: 0, max: 100, required: true })}
            {input('resourceUrl', 'Liên kết tài liệu', { type: 'url', maxLength: 2048 })}
            {textarea('description', 'Mô tả', 4000)}
          </>}
          {type === 'events' && <>
            {input('title', 'Tên sự kiện', { full: true, required: true, maxLength: 170, autoFocus: true })}
            {select('subjectId', 'Môn học', courseOptions)}
            {select('kind', 'Loại sự kiện', labels.kind)}
            {input('startAt', 'Bắt đầu (UTC+7)', { type: 'datetime-local', required: true })}
            {input('endAt', 'Kết thúc (UTC+7)', { type: 'datetime-local', required: true })}
            {input('location', 'Địa điểm', { full: true, maxLength: 250 })}
          </>}
        </div>
        {type === 'subjects' && <ScheduleFields slots={form.slots} onChange={(slots) => update('slots', slots)} />}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Hủy</button><button className="primary-btn" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button></div>
      </form>}
  </Modal>;
}

function ScheduleFields({ slots, onChange }) {
  const change = (index, key, value) => onChange(slots.map((slot, i) => index === i ? { ...slot, [key]: value } : slot));
  return <fieldset className="schedule-fields">
    <legend>Lịch học lặp theo tuần</legend>
    {slots.map((slot, index) => <div className="form-grid schedule-row" key={index}>
      <Field label="Ngày"><Picker options={weekdays} value={slot.weekday} onChange={(e) => change(index, 'weekday', Number(e.target.value))} /></Field>
      <Field label="Hình thức"><Picker options={labels.delivery} value={slot.delivery} onChange={(e) => change(index, 'delivery', e.target.value)} /></Field>
      <Field label="Bắt đầu"><input type="time" required value={slot.start} onChange={(e) => change(index, 'start', e.target.value)} /></Field>
      <Field label="Kết thúc"><input type="time" required value={slot.end} onChange={(e) => change(index, 'end', e.target.value)} /></Field>
      <Field label="Địa điểm"><input value={slot.location} onChange={(e) => change(index, 'location', e.target.value)} maxLength={250} /></Field>
      <button type="button" className="secondary-btn" onClick={() => onChange(slots.filter((_, i) => i !== index))}>Xóa buổi</button>
    </div>)}
    <button type="button" className="secondary-btn" disabled={slots.length >= 20}
      onClick={() => onChange([...slots, { weekday: 1, start: '07:30', end: '09:30', delivery: 'campus', location: '' }])}>
      <Icon name="plus" size={16} /> Thêm buổi học
    </button>
  </fieldset>;
}

export function ProfileEditor({ user, onClose, onSaved, password = false }) {
  const [form, setForm] = useState(password ? { currentPassword: '', newPassword: '' } : { name: user.name, email: user.email, program: user.program });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fields = password ? [['currentPassword', 'Mật khẩu hiện tại', 'password'], ['newPassword', 'Mật khẩu mới', 'password']]
    : [['name', 'Họ và tên', 'text'], ['email', 'Email', 'email'], ['program', 'Ngành học', 'text']];
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { onSaved(await api('/users/me' + (password ? '/password' : ''), { method: password ? 'PUT' : 'PATCH', data: form })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return <Modal title={password ? 'Đổi mật khẩu' : 'Chỉnh sửa hồ sơ'} onClose={onClose}>
    <form onSubmit={submit}>
      <div className="form-grid">{fields.map(([key, label, type], index) => <Field key={key} label={label} full>
        <input type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
          required={key !== 'program'} autoFocus={index === 0} minLength={key === 'newPassword' ? 8 : undefined}
          autoComplete={key === 'currentPassword' ? 'current-password' : key === 'newPassword' ? 'new-password' : undefined} />
      </Field>)}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Hủy</button><button className="primary-btn" disabled={busy}>Lưu thay đổi</button></div>
    </form>
  </Modal>;
}
