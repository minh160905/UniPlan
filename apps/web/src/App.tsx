import { useEffect, useState } from 'react';
import type { ChangeEvent, Dispatch, FormEvent, SetStateAction } from 'react';
import type { DeadlineDetail, ImportSource, LegacySnapshot, Notifications, Profile, ProfilePatch, Semester, Subject } from '@uniplan/contracts';
import type { AddRecord, ApiOptions, EditorState, Mutate, MutationResult, RecordId, RecordType } from './ui-types';
import { Icon } from './icons';
import { Field, Picker, ProfileEditor, RecordEditor } from './Editors';
import { CalendarPage, Dashboard, DeadlineDetails, DeadlinePage, Heading, SemesterPage, SubjectPage, Waiting } from './Pages';
import { activeTerm, api, errorMessage, formatDateTime, isRecord, reminderDays, RequestError, useResource } from './client';
import demo from '../../../database/demo.json';

const navigation = [
  ['dashboard', 'Tổng quan', 'grid'],
  ['calendar', 'Lịch học tập', 'calendar'],
  ['deadlines', 'Deadline', 'check'],
  ['subjects', 'Môn học', 'book'],
  ['semesters', 'Học kỳ', 'layers'],
  ['statistics', 'Thống kê', 'chart'],
  ['profile', 'Hồ sơ & cài đặt', 'user'],
] as const;
const parseRoute = () => {
  const [path, search] = (window.location.hash.slice(1) || window.location.pathname).split('?');
  const [, page, id] = path.split('/');
  const key = navigation.find(([name]) => name === page)?.[0] ?? 'dashboard';
  return { key, id: key === 'deadlines' && /^\d+$/.test(id ?? '') ? id : null, search: new URLSearchParams(search).get('search') || '' };
};
const go = (page: string) => { window.location.hash = '/' + page; };
const initials = (name: string) => name.trim().split(/\s+/u).slice(0, 2).map((part) => part[0]).join('').toLocaleUpperCase('vi-VN');

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    api<Profile>('/users/me', { signal: abort.signal }).then((user) => setProfile(user))
      .catch((err: unknown) => { if (!abort.signal.aborted && !(err instanceof RequestError && err.status === 401)) setError(errorMessage(err)); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    const dropSession = () => setProfile(null);
    window.addEventListener('uniplan:unauthenticated', dropSession);
    return () => { abort.abort(); window.removeEventListener('uniplan:unauthenticated', dropSession); };
  }, [retry]);
  useEffect(() => { document.documentElement.dataset.theme = profile?.theme || 'light'; }, [profile?.theme]);
  if (loading) return <div className="startup-state">Đang tải UniPlan…</div>;
  if (error) return <div className="startup-state"><p role="alert">{error}</p>
    <button className="primary-btn" onClick={() => { setError(''); setLoading(true); setRetry(retry + 1); }}>Thử lại</button>
  </div>;
  if (!profile) return <AuthScreen onAuth={setProfile} />;
  return <Workspace key={profile.id} user={profile} setUser={setProfile} />;
}

function AuthScreen({ onAuth }: { onAuth: (user: Profile) => void }) {
  const [register, setRegister] = useState(() => window.location.hash === '#/register' || window.location.pathname === '/register');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const data: Record<string, FormDataEntryValue | boolean> = Object.fromEntries(values);
    if (!register) data.remember = values.has('remember');
    setBusy(true); setError('');
    try {
      const user = await api<Profile>(register ? '/auth/register' : '/auth/login', { method: 'POST', data });
      if (register || ['#/login', '#/register'].includes(window.location.hash)) go('dashboard');
      onAuth(user);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  return <div className="auth-page backend-app">
    <div className="auth-visual">
      <div className="auth-brand"><div className="brand-mark"><Icon name="calendar" /></div><strong>UniPlan</strong></div>
      <div className="auth-message"><h1>Quản lý học kỳ <br /><em>của bạn.</em></h1>
        <p>Lịch học, deadline và tiến độ của từng môn trong cùng một không gian.</p></div>
      <div className="auth-orbit" aria-hidden="true"><i /><i /><i /></div>
    </div>
    <div className="auth-form-wrap">
      <form key={register ? 'register' : 'login'} className="auth-form" onSubmit={submit}>
        <div className="mobile-auth-brand"><div className="brand-mark"><Icon name="calendar" /></div><strong>UniPlan</strong></div>
        <h2>{register ? 'Đăng ký tài khoản' : 'Đăng nhập UniPlan'}</h2>
        {register && <Field label="Họ và tên"><input name="name" autoComplete="name" required maxLength={100} /></Field>}
        <Field label="Email"><input name="email" type="email" autoComplete="email" required maxLength={254} /></Field>
        {register && <Field label="Ngành học"><input name="program" maxLength={120} /></Field>}
        <Field label="Mật khẩu"><div className="password-field">
          <input name="password" type={visible ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} maxLength={128} />
          <button type="button" onClick={() => setVisible(!visible)}>{visible ? 'Ẩn' : 'Hiện'}</button>
        </div></Field>
        {!register && <label className="auth-remember"><input type="checkbox" name="remember" /> Ghi nhớ đăng nhập</label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-btn auth-submit" disabled={busy}>{busy ? 'Đang xử lý…' : register ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
        <div className="auth-switch">{register ? 'Đã có tài khoản?' : 'Chưa có tài khoản?'} <button type="button" onClick={() => {
          setError(''); setRegister(!register); go(register ? 'login' : 'register');
        }}>{register ? 'Đăng nhập' : 'Đăng ký'}</button></div>
      </form>
    </div>
  </div>;
}

function Workspace({ user, setUser }: { user: Profile; setUser: Dispatch<SetStateAction<Profile | null>> }) {
  const [route, setRoute] = useState(parseRoute);
  const [mobile, setMobile] = useState(false);
  const [selectedTerm, setSelectedTerm] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [profileEditor, setProfileEditor] = useState<'profile' | 'password' | null>(null);
  const [details, setDetails] = useState<RecordId | null>(route.id);
  const [notice, setNotice] = useState<{ text: string; failed: boolean } | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [query, setQuery] = useState('');
  const semesters = useResource<Semester[]>('/semesters', version);
  const courses = useResource<Subject[]>('/subjects', version);
  const notifications = useResource<Notifications>('/notifications', version);
  const terms = semesters.data ?? [];
  const term = activeTerm(terms, selectedTerm);
  const subjects = (courses.data ?? []).filter((item) => item.semesterId === term?.id);

  useEffect(() => {
    const switchPage = () => {
      const next = parseRoute();
      setRoute(next); setDetails(next.id); setMobile(false); setNotificationOpen(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', switchPage);
    return () => window.removeEventListener('hashchange', switchPage);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    const timer = window.setInterval(() => setVersion((n) => n + 1), 120_000);
    return () => window.clearInterval(timer);
  }, []);
  const feedback = (text: string, failed = false) => setNotice({ text, failed });
  const changed = (message?: string) => { setVersion((n) => n + 1); if (message) feedback(message); };
  const mutate: Mutate = async <T = void,>(path: string, options?: ApiOptions, message?: string): Promise<MutationResult<T>> => {
    try {
      const result = await api<T>(path, options);
      changed(message);
      return { ok: true, result };
    } catch (err) {
      feedback(errorMessage(err), true);
      return { ok: false };
    }
  };
  const remove = async (type: RecordType, item: { id: RecordId }, prompt: string) => {
    if (!window.confirm(prompt)) return false;
    const { ok } = await mutate(`/${type}/${item.id}`, { method: 'DELETE' }, 'Đã xóa bản ghi');
    if (ok && type === 'deadlines') closeDetails();
    return ok;
  };
  const changeStatus = (id: RecordId, status: 'pending' | 'in_progress' | 'completed') => mutate<DeadlineDetail>(`/deadlines/${id}/status`, { method: 'PATCH', data: { status } }, status === 'completed' ? 'Đã hoàn thành deadline' : 'Đã mở lại deadline');
  const add: AddRecord = (type, item, day) => setEditor({ type, item, day });
  const openDetails = (id: RecordId) => { setNotificationOpen(false); setDetails(id); };
  const closeDetails = () => { setDetails(null); if (route.id) go('deadlines'); };
  const updateProfile = async (changes: ProfilePatch) => {
    const { result } = await mutate<Profile>('/users/me', { method: 'PATCH', data: changes }, 'Đã lưu cài đặt');
    if (result) setUser(result);
  };
  const signOut = async () => {
    const { ok } = await mutate('/auth/logout', { method: 'POST' });
    if (ok) { go('login'); setUser(null); }
  };
  const pickTerm = (id: number) => { setSelectedTerm(id); go('dashboard'); };
  const activateTerm = async (id: number) => {
    if ((await mutate(`/semesters/${id}`, { method: 'PATCH', data: { state: 'current' } }, 'Đã đổi học kỳ hiện tại')).ok) setSelectedTerm(id);
  };
  const title = navigation.find(([key]) => key === route.key)?.[1] ?? 'Tổng quan';
  const editorTermId = editor?.item && 'semesterId' in editor.item ? editor.item.semesterId : term?.id;
  const editorSubjects = (courses.data ?? []).filter((item) => item.semesterId === editorTermId);
  const pageBusy = !semesters.data || !courses.data;
  return <div className="app-shell backend-app">
    <aside className={`sidebar ${mobile ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Icon name="calendar" /></div><div><strong>UniPlan</strong><span>Lịch học sinh viên</span></div>
        <button className="icon-btn side-close" onClick={() => setMobile(false)} aria-label="Đóng menu"><Icon name="x" /></button></div>
      <nav className="side-nav">{navigation.map(([key, label, icon]) => <button key={key} className={route.key === key ? 'active' : ''} onClick={() => { go(key); setMobile(false); }}>
        <Icon name={icon} /><span>{label}</span></button>)}</nav>
      <div className="sidebar-bottom"><button onClick={signOut}><Icon name="logout" /><span>Đăng xuất</span></button></div>
    </aside>
    {mobile && <div onClick={() => setMobile(false)} className="scrim" />}
    <main className="main-content">
      <header className="topbar">
        <div className="top-title"><button className="icon-btn menu-btn" onClick={() => setMobile(true)} aria-label="Mở menu"><Icon name="menu" /></button><h1>{title}</h1></div>
        <div className="top-actions">
          <form className="global-search" onSubmit={(event) => { event.preventDefault(); go('deadlines?search=' + encodeURIComponent(query)); }}>
            <Icon name="search" size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm deadline" aria-label="Tìm deadline toàn ứng dụng" />
          </form>
          {term && <Picker className="term-picker" aria-label="Học kỳ đang xem" options={Object.fromEntries(terms.map((item) => [item.id, item.name]))}
            value={term.id} onChange={(e) => setSelectedTerm(Number(e.target.value))} />}
          <button className="icon-btn theme-control" onClick={() => updateProfile({ theme: user.theme === 'dark' ? 'light' : 'dark' })} aria-label="Đổi chế độ sáng tối">
            <Icon name={user.theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <div className="notification-wrap">
            <button className="icon-btn notification-btn" aria-label={`Thông báo (${notifications.data?.unread ?? 0} chưa đọc)`} aria-expanded={notificationOpen}
              onClick={() => setNotificationOpen(!notificationOpen)}><Icon name="bell" />{Boolean(notifications.data?.unread) && <i />}</button>
            {notificationOpen && <div className="popover notifications">
              <div className="popover-head"><strong>Nhắc việc ({notifications.data?.unread ?? 0})</strong>
                <button disabled={!notifications.data?.unread} onClick={() => mutate('/notifications/read', { method: 'POST' })}>Đánh dấu đã đọc</button></div>
              {notifications.data?.items.length ? notifications.data.items.map((item) => <button className={`notice reminder-item ${item.level === 'soon' ? '' : 'urgent'}`}
                key={item.id} onClick={() => { if (!item.read) mutate(`/notifications/${item.id}/read`, { method: 'POST' }); openDetails(item.id); }}>
                <span><Icon name="clock" size={15} /></span><div><strong>{item.title}</strong><p>{item.subject} · {formatDateTime(item.due)}</p>
                  <small>{item.level === 'overdue' ? 'Quá hạn' : item.level === 'urgent' ? 'Còn dưới 24 giờ' : 'Sắp đến hạn'}{!item.read && ' · Chưa đọc'}</small></div>
              </button>) : <p>{notifications.error || 'Chưa có nhắc việc.'}</p>}
            </div>}
          </div>
          <button className="avatar-btn" onClick={() => go('profile')} aria-label="Hồ sơ cá nhân"><span>{initials(user.name)}</span></button>
        </div>
      </header>
      <div className="page-wrap">
        {pageBusy ? <Waiting resource={semesters.error ? semesters : courses} /> : <>
          {route.key === 'dashboard' && <Dashboard term={term} user={user} version={version} onOpen={openDetails} onAdd={add} />}
          {route.key === 'statistics' && <Dashboard statistics term={term} user={user} version={version} onOpen={openDetails} onAdd={add} />}
          {route.key === 'deadlines' && <DeadlinePage key={route.search} initialSearch={route.search} term={term} version={version} subjects={subjects} onAdd={add} onOpen={openDetails} onStatus={changeStatus} />}
          {route.key === 'subjects' && <SubjectPage subjects={subjects} term={term} onAdd={add} onDelete={remove} />}
          {route.key === 'semesters' && <SemesterPage terms={terms} onAdd={add} onActivate={activateTerm} onPick={pickTerm} onDelete={remove} />}
          {route.key === 'calendar' && <CalendarPage term={term} version={version} onOpen={openDetails} onAdd={add} onDelete={remove} />}
          {route.key === 'profile' && <ProfilePage user={user} version={version} onUpdate={updateProfile} onEdit={setProfileEditor} onMutate={mutate} onError={(text) => feedback(text, true)} />}
        </>}
      </div>
    </main>
    {details && !editor && <DeadlineDetails id={details} version={version} onClose={closeDetails} onAdd={add} onDelete={remove} onStatus={changeStatus} onChanged={changed} />}
    {editor && <RecordEditor editor={editor} term={term} terms={terms} subjects={editorSubjects} user={user} onClose={() => setEditor(null)}
      onSaved={(item, type) => { setEditor(null); if (type === 'semesters') setSelectedTerm(Number(item.id)); changed('Đã lưu thay đổi'); }} />}
    {profileEditor && <ProfileEditor user={user} password={profileEditor === 'password'} onClose={() => setProfileEditor(null)}
      onSaved={(value) => { setUser(value); setProfileEditor(null); changed('Đã cập nhật tài khoản'); }} />}
    {notice && <div className={`toast ${notice.failed ? 'error-toast' : ''}`} role={notice.failed ? 'alert' : 'status'}>{notice.text}</div>}
  </div>;
}

function browserSnapshot() {
  try {
    const deadlines: unknown = JSON.parse(window.localStorage.getItem('uniplan-deadlines') ?? 'null');
    return Array.isArray(deadlines) && deadlines.length && deadlines.every(isRecord) ? { deadlines, subjects: demo.subjects } : null;
  } catch { return null; }
}

function ProfilePage({ user, version, onUpdate, onEdit, onMutate, onError }: {
  user: Profile; version: number; onUpdate: (changes: ProfilePatch) => Promise<void>;
  onEdit: (kind: 'profile' | 'password') => void; onMutate: Mutate; onError: (message: string) => void;
}) {
  const imports = useResource<ImportSource[]>('/imports', version);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<LegacySnapshot | null>(browserSnapshot);
  const load = async (kind: ImportSource, data?: LegacySnapshot | null) => {
    setBusy(true);
    try { await onMutate('/imports/' + kind, { method: 'POST', data }, kind === 'demo' ? 'Đã nạp học kỳ mẫu' : 'Đã nhập deadline từ bản cũ'); }
    finally { setBusy(false); }
  };
  const readBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error('Tệp sao lưu vượt quá 1 MB.');
      const parsed: unknown = JSON.parse(await file.text());
      if (!isRecord(parsed) || !Array.isArray(parsed.deadlines) || !Array.isArray(parsed.subjects) || parsed.version
        || !parsed.deadlines.every(isRecord) || !parsed.subjects.every(isRecord)) throw new Error('Hãy chọn bản sao lưu JSON từ phiên bản frontend cũ.');
      setSnapshot({ deadlines: parsed.deadlines, subjects: parsed.subjects });
    } catch (err) { onError(err instanceof SyntaxError ? 'Tệp JSON không hợp lệ.' : errorMessage(err)); }
  };
  return <div className="content-page">
    <Heading title="Hồ sơ & cài đặt" />
    <div className="settings-grid">
      <section className="panel profile-card data-panel">
        <div className="profile-avatar">{initials(user.name)}</div><h3>{user.name}</h3><p>{user.email}</p><p>{user.program}</p>
        <button className="secondary-btn" onClick={() => onEdit('profile')}>Chỉnh sửa hồ sơ</button>
        <button className="secondary-btn" onClick={() => onEdit('password')}>Đổi mật khẩu</button>
      </section>
      <div className="settings-stack">
        <section className="panel data-panel">
          <h3>Tùy chọn</h3>
          <label className="setting-row"><span>Giao diện</span><Picker options={{ light: 'Sáng', dark: 'Tối' }} value={user.theme}
            onChange={(event) => onUpdate({ theme: event.target.value === 'dark' ? 'dark' : 'light' })} /></label>
          <label className="setting-row"><span>Nhắc việc trong ứng dụng</span><input type="checkbox" checked={user.notificationsEnabled}
            onChange={(event) => onUpdate({ notificationsEnabled: event.target.checked })} /></label>
          <label className="setting-row"><span>Mốc nhắc mặc định</span><Picker options={{ 1: '1 ngày', 3: '3 ngày', 7: '7 ngày' }} value={user.reminderDays}
            onChange={(event) => onUpdate({ reminderDays: reminderDays(event.target.value) })} /></label>
        </section>
        <section className="panel data-panel">
          <h3>Xuất dữ liệu</h3>
          <div className="record-actions">{['csv', 'json', 'ics'].map((format) => <a href={'/api/exports/' + format} className="secondary-btn" key={format}>Tải {format.toUpperCase()}</a>)}</div>
        </section>
        <section className="panel data-panel">
          <h3>Dữ liệu mẫu</h3><p>Nạp ba học kỳ có môn, lịch học, sự kiện, deadline và checklist để chạy thử.</p>
          <button className="secondary-btn" disabled={busy || !imports.data || imports.data.includes('demo')} onClick={() => load('demo')}>
            {imports.data?.includes('demo') ? 'Đã nạp dữ liệu mẫu' : 'Nạp bộ mẫu'}</button>
        </section>
        <section className="panel data-panel">
          <h3>Nhập deadline từ bản cũ</h3>
          <p>Chọn bản sao lưu JSON hoặc dùng dữ liệu đã lưu từ phiên bản cũ trong trình duyệt này.</p>
          <div className="inline-form"><input type="file" accept=".json,application/json" aria-label="Bản sao lưu phiên bản cũ" onChange={readBackup} />
            <button className="secondary-btn" disabled={busy || !snapshot?.deadlines.length || !imports.data || imports.data.includes('browser')}
              onClick={() => load('browser', snapshot)}>Nhập {snapshot?.deadlines.length ?? 0} deadline</button></div>
          {imports.data?.includes('browser') && <p>Tài khoản này đã nhập dữ liệu từ bản cũ.</p>}
          {imports.error && <p className="form-error">{imports.error}</p>}
        </section>
      </div>
    </div>
  </div>;
}
