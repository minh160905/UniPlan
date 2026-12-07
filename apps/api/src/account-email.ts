import { createHash, randomBytes } from 'node:crypto';
import { hashPassword } from './auth.js';
import { transaction, type Database } from './storage.js';
import { ApiError, reject } from './validation.js';

type Purpose = 'verify' | 'change' | 'reset';
export interface AccountMail {
  origin: string;
  send: (mail: { to: string; subject: string; text: string }) => Promise<void>;
}
type TokenRow = { student_id: number; purpose: Purpose; email: string };
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const subjects = { verify: 'Xác minh email UniPlan', change: 'Xác nhận email mới UniPlan', reset: 'Đặt lại mật khẩu UniPlan' };

export function resendAccountMail(origin: string, key: string, from: string): AccountMail {
  const url = new URL(origin);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))))
    throw Error('APP_PUBLIC_URL must be an HTTPS origin or localhost.');
  return {
    origin: url.origin,
    async send(mail) {
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, ...mail }),
        signal: AbortSignal.timeout(5000),
      });
      if (!result.ok) throw Error('Mail delivery failed (HTTP ' + result.status + ')');
    },
  };
}

export function createAccountEmail(db: Database, transport?: AccountMail) {
  const mail = () => transport ?? reject('Máy chủ chưa cấu hình gửi email.', 503);
  const identity = (id: number) => db.get<{ email: string; email_verified: boolean }>('SELECT email,email_verified FROM students WHERE id=?', id);
  async function issue(id: number, purpose: Purpose, email: string) {
    const sender = mail();
    const now = Date.now(), token = randomBytes(32).toString('hex'), hash = digest(token);
    const saved = await db.run(`
      INSERT INTO account_tokens(student_id,purpose,token_hash,email,issued_at,expires_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT (student_id,purpose) DO UPDATE SET token_hash=excluded.token_hash,
        email=excluded.email,issued_at=excluded.issued_at,expires_at=excluded.expires_at
      WHERE account_tokens.issued_at < ?`,
      id, purpose, hash, email, new Date(now).toISOString(),
      new Date(now + (purpose === 'reset' ? 30 : 60) * 60_000).toISOString(), new Date(now - 60_000).toISOString(),
    );
    if (!saved.changes) return;
    const path = purpose === 'reset' ? '/reset-password' : '/confirm-email';
    const link = sender.origin + path + '#token=' + token;
    try {
      await sender.send({ to: email, subject: subjects[purpose], text: `Mở liên kết để tiếp tục: ${link}\n\nLiên kết chỉ dùng một lần. Nếu bạn không yêu cầu, hãy bỏ qua email.` });
    } catch {
      await db.run('DELETE FROM account_tokens WHERE token_hash=?', hash);
      throw new ApiError(503, 'Chưa gửi được email. Vui lòng thử lại.', 'EMAIL_DELIVERY_FAILED');
    }
  }
  async function withToken<T>(token: string, purposes: Purpose[], apply: (row: TokenRow) => Promise<T>) {
    const hash = digest(token);
    const invalid = () => reject('Liên kết đã hết hạn hoặc đã được sử dụng.', 400);
    return transaction(db, async () => {
      const lookup = await db.get<{ student_id: number }>('SELECT student_id FROM account_tokens WHERE token_hash=?', hash);
      if (!lookup) return invalid();
      await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', lookup.student_id);
      const row = await db.get<TokenRow>('SELECT student_id,purpose,email FROM account_tokens WHERE token_hash=? AND expires_at>? FOR UPDATE', hash, new Date().toISOString());
      if (!row || !purposes.includes(row.purpose)) return invalid();
      const result = await apply(row);
      await db.run('DELETE FROM account_tokens WHERE token_hash=?', hash);
      return result;
    });
  }
  return {
    enabled: Boolean(transport),
    async settings(id: number) { return { enabled: Boolean(transport), verified: (await identity(id))?.email_verified ?? false }; },
    async verify(id: number) {
      const row = await identity(id);
      if (row && !row.email_verified) await issue(id, 'verify', row.email);
    },
    async change(id: number, email: string) {
      if (email === (await identity(id))?.email) reject('Hãy nhập địa chỉ email mới.');
      if (await db.get('SELECT 1 FROM students WHERE email=?', email)) reject('Email này đã được sử dụng.', 409);
      await issue(id, 'change', email);
    },
    async requestReset(email: string) {
      mail();
      const row = await db.get<{ id: number }>('SELECT s.id FROM students s JOIN credentials c ON c.student_id=s.id WHERE s.email=? AND s.email_verified', email);
      // Reply before contacting the mail provider, with the same response for unknown addresses.
      if (row) void issue(row.id, 'reset', email).catch(() => console.error('Password reset email delivery failed'));
    },
    confirm(token: string) {
      return withToken(token, ['verify', 'change'], async row => {
        if (row.purpose === 'verify' && (await identity(row.student_id))?.email !== row.email)
          reject('Địa chỉ email đã thay đổi. Hãy yêu cầu liên kết mới.');
        await db.run('UPDATE students SET email=?,email_verified=true WHERE id=?', row.email, row.student_id);
        if (row.purpose === 'change') {
          await db.run('DELETE FROM account_tokens WHERE student_id=?', row.student_id);
          await db.run('DELETE FROM sessions WHERE student_id=?', row.student_id);
        }
      });
    },
    reset(token: string, password: string) {
      return withToken(token, ['reset'], async row => {
        const account = await identity(row.student_id);
        if (account?.email !== row.email || !account.email_verified) reject('Hãy yêu cầu liên kết đặt lại mật khẩu mới.');
        const result = await db.run('UPDATE credentials SET password_hash=? WHERE student_id=?', await hashPassword(password), row.student_id);
        if (!result.changes) reject('Hãy đăng nhập bằng Google.');
        await db.run('DELETE FROM sessions WHERE student_id=?', row.student_id);
        await db.run("DELETE FROM account_tokens WHERE student_id=? AND purpose='change'", row.student_id);
      });
    },
  };
}
