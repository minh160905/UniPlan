import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { transaction } from './storage.mjs';
import * as v from './validation.mjs';

const derive = promisify(scrypt);
const COOKIE = 'uniplan_session';
const sessionLength = 12 * 3600;
const rememberedLength = 30 * 86400;
const tokenDigest = (token) => createHash('sha256').update(token).digest('hex');
const hashOptions = { N: 32_768, maxmem: 64 * 1024 * 1024 };
const fakeHash = `${'0'.repeat(32)}:${'0'.repeat(128)}`;

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64, hashOptions);
  return `${salt}:${hash.toString('hex')}`;
}

async function matches(password, stored) {
  const [salt, hex] = stored.split(':');
  const candidate = await derive(password, salt, 64, hashOptions);
  return timingSafeEqual(candidate, Buffer.from(hex, 'hex'));
}

export function createAuth(db, secureCookie) {
  const attempts = new Map();
  const profileSql = `SELECT id, name, email, program, theme, reminder_days AS reminderDays,
    notifications_enabled AS notificationsEnabled FROM students WHERE id = ?`;
  const profile = (id) => {
    const row = db.prepare(profileSql).get(id);
    return row && { ...row, notificationsEnabled: Boolean(row.notificationsEnabled) };
  };
  const cookieOptions = `Path=/; HttpOnly; SameSite=Lax${secureCookie ? '; Secure' : ''}`;
  const cookieToken = (req) => req.headers.cookie?.match(/(?:^|;\s*)uniplan_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const session = (req) => {
    const token = cookieToken(req);
    if (!token) return null;
    return db.prepare('SELECT student_id AS id FROM sessions WHERE token_hash = ? AND expires_at > ?')
      .get(tokenDigest(token), Date.now())?.id ?? null;
  };
  function throttle(req) {
    const now = Date.now();
    const address = req.socket.remoteAddress;
    if (attempts.size > 512) for (const [key, state] of attempts) if (state.until <= now) attempts.delete(key);
    const past = attempts.get(address);
    const state = !past || past.until <= now ? { count: 0, until: now + 15 * 60_000 } : past;
    if (++state.count > 20) v.reject('Quá nhiều lần thử. Vui lòng thử lại sau.', 429);
    attempts.set(address, state);
  }
  function newSession(studentId, res, remember) {
    const token = randomBytes(32).toString('hex');
    const age = remember ? rememberedLength : sessionLength;
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(tokenDigest(token), studentId, Date.now() + age * 1000);
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; ${cookieOptions}${remember ? `; Max-Age=${age}` : ''}`);
    return profile(studentId);
  }
  return {
    profile,
    session,
    async register(input, req, res) {
      throttle(req);
      const name = v.string(input.name, 'Họ tên', 100);
      const address = v.email(input.email);
      const program = v.string(input.program ?? '', 'Ngành học', 120, 0);
      const encoded = await hashPassword(v.password(input.password));
      const studentId = transaction(db, () => {
        if (db.prepare('SELECT 1 FROM students WHERE email = ?').get(address)) v.reject('Email đã được đăng ký.', 409);
        const { lastInsertRowid } = db.prepare('INSERT INTO students (name, email, program) VALUES (?, ?, ?)').run(name, address, program);
        db.prepare('INSERT INTO credentials VALUES (?, ?)').run(lastInsertRowid, encoded);
        return lastInsertRowid;
      });
      return newSession(studentId, res, false);
    },
    async login(input, req, res) {
      throttle(req);
      const address = v.email(input.email);
      const raw = v.password(input.password, 1);
      const remember = v.boolean(input.remember ?? false, 'Ghi nhớ đăng nhập');
      const row = db.prepare(`SELECT c.* FROM credentials c JOIN students s ON s.id = c.student_id WHERE s.email = ?`).get(address);
      const correct = await matches(raw, row?.password_hash ?? fakeHash);
      if (!correct || !row || !db.prepare('SELECT 1 FROM credentials WHERE student_id = ? AND password_hash = ?').get(row.student_id, row.password_hash)) {
        v.reject('Email hoặc mật khẩu không đúng.', 401);
      }
      return newSession(row.student_id, res, remember);
    },
    logout(req, res) {
      const token = cookieToken(req);
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenDigest(token));
      res.setHeader('Set-Cookie', `${COOKIE}=; ${cookieOptions}; Max-Age=0`);
    },
    update(studentId, input) {
      const current = profile(studentId);
      const name = v.string(input.name ?? current.name, 'Họ tên', 100);
      const address = v.email(input.email ?? current.email);
      const program = v.string(input.program ?? current.program, 'Ngành học', 120, 0);
      const theme = v.option(input.theme ?? current.theme, 'Giao diện', ['light', 'dark']);
      const reminder = v.option(input.reminderDays ?? current.reminderDays, 'Mốc nhắc việc', [1, 3, 7]);
      const enabled = v.boolean(input.notificationsEnabled ?? current.notificationsEnabled, 'Thông báo');
      if (db.prepare('SELECT 1 FROM students WHERE email = ? AND id != ?').get(address, studentId)) v.reject('Email đã được đăng ký.', 409);
      db.prepare('UPDATE students SET name=?, email=?, program=?, theme=?, reminder_days=?, notifications_enabled=? WHERE id=?')
        .run(name, address, program, theme, reminder, Number(enabled), studentId);
      return profile(studentId);
    },
    async changePassword(studentId, input, req, res) {
      throttle(req);
      const row = db.prepare('SELECT password_hash FROM credentials WHERE student_id = ?').get(studentId);
      const next = v.password(input.newPassword);
      if (!await matches(v.password(input.currentPassword, 1), row.password_hash)) v.reject('Mật khẩu hiện tại không đúng.');
      const encoded = await hashPassword(next);
      transaction(db, () => {
        const result = db.prepare('UPDATE credentials SET password_hash = ? WHERE student_id = ? AND password_hash = ?').run(encoded, studentId, row.password_hash);
        if (!result.changes) v.reject('Mật khẩu đã thay đổi. Vui lòng đăng nhập lại.', 409);
        db.prepare('DELETE FROM sessions WHERE student_id = ?').run(studentId);
      });
      return newSession(studentId, res, false);
    },
  };
}
