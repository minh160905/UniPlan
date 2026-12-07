import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { Request, Response } from 'express';
import type { AuthMethods, GoogleSignInConfig } from '@uniplan/contracts';
import { googleIdentities, students } from './db/schema.js';
import { transaction, type Database } from './storage.js';
import type { createAuth } from './auth.js';
import { ApiError, reject } from './validation.js';

const client = new OAuth2Client();
export type GoogleVerifier = (credential: string, audience: string) => Promise<unknown>;
const verifyGoogle: GoogleVerifier = async (credential, audience) =>
  (await client.verifyIdToken({ idToken: credential, audience })).getPayload();
const claimsSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  email_verified: z.literal(true),
  iss: z.enum(['accounts.google.com', 'https://accounts.google.com']),
  aud: z.union([z.string(), z.array(z.string())]),
  azp: z.string().optional(),
  exp: z.number(),
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().optional(),
});
const hash = (value: string) => createHash('sha256').update(value).digest('hex');

export function createGoogleAuth(db: Database, auth: ReturnType<typeof createAuth>, options: {
  clientId: string;
  secureCookie: boolean;
  verify?: GoogleVerifier; // Dependency injection for tests; never selected by HTTP/environment.
}) {
  const cookieName = options.secureCookie ? '__Host-uniplan_google' : 'uniplan_google';
  const cookieOptions = `Path=/; HttpOnly; SameSite=Strict${options.secureCookie ? '; Secure' : ''}`;
  const nonceCookie = (req: Request) => req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  const challengeAttempts = new Map<string, { count: number; until: number }>();
  function limitChallenges(req: Request) {
    const now = Date.now();
    for (const [key, value] of challengeAttempts) if (value.until <= now) challengeAttempts.delete(key);
    const key = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    if (challengeAttempts.size >= 4096 && !challengeAttempts.has(key)) reject('Quá nhiều lần thử. Vui lòng thử lại sau.', 429);
    const state = challengeAttempts.get(key) ?? { count: 0, until: now + 60_000 };
    challengeAttempts.set(key, state);
    if (++state.count > 60) reject('Quá nhiều lần thử. Vui lòng thử lại sau.', 429);
  }
  async function configuration(req: Request, res: Response): Promise<GoogleSignInConfig> {
    if (!options.clientId) return { enabled: false };
    limitChallenges(req);
    const now = new Date().toISOString();
    const previous = nonceCookie(req);
    if (previous && /^[a-f0-9]{64}$/.test(previous) && await db.get(
      'SELECT 1 FROM google_challenges WHERE nonce_hash=? AND expires_at>?', hash(previous), now,
    )) return { enabled: true, clientId: options.clientId, nonce: previous };
    const nonce = randomBytes(32).toString('hex');
    await transaction(db, async () => {
      await db.run('DELETE FROM google_challenges WHERE expires_at<=?', now);
      await db.run('INSERT INTO google_challenges VALUES (?,?)', hash(nonce), new Date(Date.now() + 600_000).toISOString());
    });
    res.append('Set-Cookie', `${cookieName}=${nonce}; ${cookieOptions}; Max-Age=600`);
    return { enabled: true, clientId: options.clientId, nonce };
  }
  async function methods(uid: number): Promise<AuthMethods> {
    return {
      password: Boolean(await db.get('SELECT 1 FROM credentials WHERE student_id=?', uid)),
      google: Boolean(await db.get('SELECT 1 FROM google_identities WHERE student_id=?', uid)),
    };
  }
  async function authenticate(input: Record<string, unknown>, req: Request, res: Response, linkUserId?: number) {
    if (!options.clientId) throw new ApiError(503, 'Đăng nhập Google hiện chưa sẵn sàng.', 'GOOGLE_DISABLED');
    if (!linkUserId && await auth.session(req)) reject('Vui lòng đăng xuất trước khi đăng nhập bằng tài khoản khác.', 409);
    const success = auth.throttle(req, 'google-sign-in');
    const nonce = nonceCookie(req);
    if (!nonce || !/^[a-f0-9]{64}$/.test(nonce)) throw new ApiError(403, 'Vui lòng tải lại nút Google và thử lại.', 'GOOGLE_CHALLENGE_INVALID');
    if (!await db.get('SELECT 1 FROM google_challenges WHERE nonce_hash=? AND expires_at>?', hash(nonce), new Date().toISOString()))
      throw new ApiError(403, 'Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.', 'GOOGLE_CHALLENGE_INVALID');
    let payload: unknown;
    try { payload = await (options.verify ?? verifyGoogle)(String(input.credential), options.clientId); }
    catch {
      throw new ApiError(401, 'Không xác thực được tài khoản Google. Vui lòng thử lại.', 'GOOGLE_TOKEN_INVALID');
    }
    const checked = claimsSchema.safeParse(payload);
    if (!checked.success) throw new ApiError(401, 'Thông tin tài khoản Google không hợp lệ hoặc email chưa được xác minh.', 'GOOGLE_TOKEN_INVALID');
    const claims = checked.data;
    const audienceMatches = typeof claims.aud === 'string' ? claims.aud === options.clientId : claims.aud.includes(options.clientId);
    if (!audienceMatches || (claims.azp && claims.azp !== options.clientId) || claims.exp <= Date.now() / 1000 || claims.nonce !== nonce)
      throw new ApiError(401, 'Phiên đăng nhập Google không hợp lệ. Vui lòng thử lại.', 'GOOGLE_TOKEN_INVALID');
    const result = await transaction(db, async () => {
      const consumed = await db.run('DELETE FROM google_challenges WHERE nonce_hash=? AND expires_at>?', hash(nonce), new Date().toISOString());
      if (!consumed.changes) throw new ApiError(403, 'Phiên Google đã được sử dụng hoặc hết hạn. Vui lòng thử lại.', 'GOOGLE_CHALLENGE_INVALID');
      // Serialize creation/linking by Google's stable subject, never by an email claim.
      await db.get('SELECT pg_advisory_xact_lock(hashtext(?))', 'google:' + claims.sub);
      const linked = await db.get<{ student_id: number }>('SELECT student_id FROM google_identities WHERE subject=?', claims.sub);
      let uid: number;
      if (linked) {
        if (linkUserId && linked.student_id !== linkUserId) throw new ApiError(409, 'Tài khoản Google này đã liên kết với một tài khoản UniPlan khác.', 'GOOGLE_ALREADY_LINKED');
        uid = linked.student_id;
      } else if (linkUserId) {
        await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', linkUserId);
        if (await db.get('SELECT 1 FROM google_identities WHERE student_id=?', linkUserId))
          throw new ApiError(409, 'UniPlan đã liên kết với một tài khoản Google khác.', 'GOOGLE_ALREADY_LINKED');
        uid = linkUserId;
        await db.queries.insert(googleIdentities).values({ subject: claims.sub, student_id: uid, email: claims.email });
      } else {
        if (await db.get('SELECT 1 FROM students WHERE lower(email)=?', claims.email))
          throw new ApiError(409, 'Email này đã có tài khoản UniPlan. Hãy đăng nhập bằng mật khẩu, rồi liên kết Google trong Hồ sơ & cài đặt.', 'GOOGLE_LINK_REQUIRED');
        const [student] = await db.queries.insert(students).values({
          email: claims.email,
          email_verified: true,
          name: (claims.name?.trim() || claims.email.split('@')[0]).slice(0, 100),
          program: '',
        }).returning({ id: students.id });
        uid = student.id;
        await db.queries.insert(googleIdentities).values({ subject: claims.sub, student_id: uid, email: claims.email });
      }
      await db.run('UPDATE students SET email_verified=true WHERE id=? AND email=? AND NOT email_verified', uid, claims.email);
      return linkUserId ? auth.profile(uid) : auth.newSession(uid, res, input.remember === true);
    });
    res.append('Set-Cookie', `${cookieName}=; ${cookieOptions}; Max-Age=0`);
    success();
    return result;
  }
  return { configuration, authenticate, methods };
}
