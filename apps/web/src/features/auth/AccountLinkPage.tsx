import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { api, errorMessage } from '../../client';

export function AccountLinkPage({ mode }: { mode: 'request' | 'reset' | 'confirm' }) {
  const { hash } = useLocation();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token') ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const title = mode === 'request' ? 'Quên mật khẩu' : mode === 'reset' ? 'Đặt lại mật khẩu' : 'Xác nhận email';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (mode === 'reset' && password !== confirmation) { setError('Hai mật khẩu chưa khớp.'); return; }
    setBusy(true);
    try {
      if (mode === 'request') {
        await api('/auth/request-reset', { method: 'POST', data: { email } });
        setMessage('Nếu email này đủ điều kiện, UniPlan sẽ gửi hướng dẫn đặt lại mật khẩu.');
      } else if (mode === 'reset') {
        await api('/auth/reset-password', { method: 'POST', data: { token, newPassword: password } });
        setMessage('Đã đổi mật khẩu. Hãy đăng nhập lại.');
      } else {
        await api('/auth/confirm-email', { method: 'POST', data: { token } });
        setMessage('Đã xác nhận email. Bạn có thể tiếp tục vào UniPlan.');
      }
      if (mode !== 'request') window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setPassword('');
      setConfirmation('');
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }
  const invalid = mode !== 'request' && !/^[a-f0-9]{64}$/.test(token);
  return <main className="backend-app content-page max-w-lg mx-auto">
    <form className="auth-form panel data-panel" onSubmit={submit}>
      <h2>{title}</h2>
      {message ? <p role="status">{message}</p> : invalid ? <p role="alert">Liên kết thiếu mã xác nhận.</p> : <>
        {mode === 'request' && <label>Email <input type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} /></label>}
        {mode === 'reset' && <>
          <label>Mật khẩu mới <input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label>
          <label>Nhập lại mật khẩu mới <input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-btn" disabled={busy}>{busy ? 'Đang xử lý…' : mode === 'request' ? 'Gửi hướng dẫn' : title}</button>
      </>}
      <a href={mode === 'confirm' && message ? '/profile' : '/login'}>{mode === 'confirm' && message ? 'Về hồ sơ' : 'Về trang đăng nhập'}</a>
      {mode === 'reset' && <Link to="/forgot-password">Yêu cầu liên kết mới</Link>}
    </form>
  </main>;
}
