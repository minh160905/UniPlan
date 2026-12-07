import { useState, type FormEvent } from 'react';
import type { EmailSettings } from '@uniplan/contracts';
import { Modal } from '../../Editors';
import { errorMessage } from '../../client';
import { useApiMutation } from '../../lib/queries';

export function EmailPanel({ settings, hasPassword }: { settings: EmailSettings; hasPassword: boolean }) {
  const [changing, setChanging] = useState(false);
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const mutation = useApiMutation();
  async function send(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setNotice(undefined);
    const change = Boolean(event);
    try {
      await mutation.mutateAsync({
        path: change ? '/users/me/email/change' : '/users/me/email/verify',
        options: { method: 'POST', ...(change ? { data: { email: address, currentPassword: password } } : {}) },
      });
      setNotice({ text: change ? 'Hãy mở liên kết gửi đến email mới để hoàn tất.' : 'Hãy kiểm tra hộp thư để xác minh email.' });
      setChanging(false);
      setPassword('');
      setAddress('');
    } catch (error) { setNotice({ text: errorMessage(error), error: true }); }
  }
  function close() {
    if (mutation.isPending) return;
    setChanging(false);
    setPassword('');
    setAddress('');
    setNotice(undefined);
  }
  const feedback = notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>;
  return <div className="google-account">
    <p>{settings.verified ? 'Email đã xác minh' : 'Email chưa xác minh'}</p>
    {settings.enabled && <>
      {!settings.verified && <button className="secondary-btn" disabled={mutation.isPending} onClick={() => send()}>Gửi email xác minh</button>}
      <button className="secondary-btn" disabled={mutation.isPending} onClick={() => { setNotice(undefined); setChanging(true); }}>Đổi email</button>
    </>}
    {changing ? <Modal title="Đổi email" onClose={close}>
      <form className="form-grid" onSubmit={send}>
        <label className="full">Email mới <input type="email" autoComplete="email" required value={address} onChange={event => setAddress(event.target.value)} /></label>
        {hasPassword && <label className="full">Mật khẩu hiện tại <input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>}
        {feedback}
        <button className="primary-btn" disabled={mutation.isPending}>Gửi xác nhận</button>
      </form>
    </Modal> : feedback}
  </div>;
}
