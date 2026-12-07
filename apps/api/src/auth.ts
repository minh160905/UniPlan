import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import type { Profile } from "@uniplan/contracts";
import { transaction, type Database } from "./storage.js";
import {
  students,
  credentials,
  sessions as sessionTable,
} from "./db/schema.js";
import * as v from "./validation.js";
const COOKIE = "uniplan_session";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 32768, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
async function matches(password: string, stored: string) {
  const [salt, hex] = stored.split(":");
  const result = await derive(password, salt);
  const hash = Buffer.from(hex, "hex");
  return hash.length === result.length && timingSafeEqual(result, hash);
}
export interface Session {
  id: number;
  csrf_token: string;
  token_hash: string;
}
export function createAuth(db: Database, secureCookie: boolean, verifiedChanges = false) {
  const attempts = new Map<string, { count: number; until: number }>();
  const profile = (id: number) =>
    db
      .get<Profile>(
        'SELECT id,name,email,program,theme,reminder_days AS "reminderDays",notifications_enabled AS "notificationsEnabled" FROM students WHERE id=?',
        id,
      )
      .then((row) => row ?? v.reject("Vui lòng đăng nhập.", 401));
  const cookieOptions = `Path=/; HttpOnly; SameSite=Lax${secureCookie ? "; Secure" : ""}`;
  const cookieToken = (req: Request) =>
    req.headers.cookie?.match(
      /(?:^|;\s*)uniplan_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1];
  async function session(req: Request): Promise<Session | null> {
    const token = cookieToken(req);
    if (!token) return null;
    return (
      (await db.get<Session>(
        "SELECT student_id AS id,csrf_token,token_hash FROM sessions WHERE token_hash=? AND expires_at>?",
        digest(token),
        new Date().toISOString(),
      )) ?? null
    );
  }
  function throttle(req: Request, email: string) {
    const now = Date.now();
    for (const [key, state] of attempts)
      if (state.until <= now) attempts.delete(key);
    const key = (req.ip ?? req.socket.remoteAddress ?? "unknown") + ":" + email;
    if (attempts.size >= 4096 && !attempts.has(key))
      v.reject("Quá nhiều lần thử.", 429);
    const state = attempts.get(key) ?? { count: 0, until: now + 15 * 60000 };
    attempts.set(key, state);
    if (++state.count > 20)
      v.reject("Quá nhiều lần thử. Vui lòng thử lại sau.", 429);
    return () => {
      state.count = Math.max(0, state.count - 1);
    };
  }
  async function newSession(id: number, res: Response, remember: boolean) {
    const token = randomBytes(32).toString("hex");
    const age = remember ? 30 * 86400 : 12 * 3600;
    await db.run(
      "DELETE FROM sessions WHERE expires_at<=?",
      new Date().toISOString(),
    );
    await db.queries
      .insert(sessionTable)
      .values({
        token_hash: digest(token),
        student_id: id,
        expires_at: new Date(Date.now() + age * 1000).toISOString(),
        csrf_token: randomBytes(32).toString("hex"),
      });
    res.setHeader(
      "Set-Cookie",
      `${COOKIE}=${token}; ${cookieOptions}${remember ? `; Max-Age=${age}` : ""}`,
    );
    return profile(id);
  }
  return {
    profile,
    session,
    newSession,
    throttle,
    async requireCurrentPassword(id: number, input: unknown) {
      const row = await db.get<{ password_hash: string }>('SELECT password_hash FROM credentials WHERE student_id=?', id);
      if (row && !(await matches(v.password(input, 1), row.password_hash))) v.reject('Mật khẩu hiện tại không đúng.', 403);
    },
    async register(
      input: Record<string, unknown>,
      req: Request,
      res: Response,
    ) {
      const name = v.string(input.name, "Họ tên", 100),
        email = v.email(input.email),
        program = v.string(input.program ?? "", "Ngành học", 120, 0);
      const success = throttle(req, email);
      const encoded = await hashPassword(v.password(input.password));
      const result = await transaction(db, async () => {
        const [row] = await db.queries
          .insert(students)
          .values({ name, email, program })
          .returning({ id: students.id });
        await db.queries
          .insert(credentials)
          .values({ student_id: row.id, password_hash: encoded });
        return newSession(row.id, res, false);
      });
      success();
      return result;
    },
    async login(input: Record<string, unknown>, req: Request, res: Response) {
      const email = v.email(input.email),
        raw = v.password(input.password, 1),
        remember = v.boolean(input.remember ?? false, "Ghi nhớ đăng nhập");
      const success = throttle(req, email);
      const row = await db.get<{ student_id: number; password_hash: string }>(
        "SELECT c.* FROM credentials c JOIN students s ON s.id=c.student_id WHERE s.email=?",
        email,
      );
      const correct = await matches(
        raw,
        row?.password_hash ?? `${"0".repeat(32)}:${"0".repeat(128)}`,
      );
      if (!correct || !row) v.reject("Email hoặc mật khẩu không đúng.", 401);
      const result = await transaction(db, async () => {
        await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', row.student_id);
        const fresh = await db.get(
          "SELECT 1 FROM credentials c JOIN students s ON s.id=c.student_id WHERE c.student_id=? AND c.password_hash=? AND s.email=? FOR UPDATE OF c",
          row.student_id,
          row.password_hash,
          email,
        );
        if (!fresh) v.reject("Email hoặc mật khẩu không đúng.", 401);
        return newSession(row.student_id, res, remember);
      });
      success();
      return result;
    },
    async logout(req: Request, res: Response) {
      const token = cookieToken(req);
      if (token)
        await db.run("DELETE FROM sessions WHERE token_hash=?", digest(token));
      res.setHeader("Set-Cookie", `${COOKIE}=; ${cookieOptions}; Max-Age=0`);
    },
    async update(id: number, input: Record<string, unknown>) {
      return transaction(db, async () => {
        await db.get("SELECT id FROM students WHERE id=? FOR UPDATE", id);
        const old = await profile(id);
        const email = v.email(input.email ?? old.email);
        if (verifiedChanges && email !== old.email)
          throw new v.ApiError(409, 'Hãy dùng mục Đổi email để xác minh địa chỉ mới.', 'EMAIL_VERIFICATION_REQUIRED');
        await db.run(
          "UPDATE students SET name=?,email_verified=(email_verified AND email=?),email=?,program=?,theme=?,reminder_days=?,notifications_enabled=? WHERE id=?",
          v.string(input.name ?? old.name, "Họ tên", 100),
          email,
          email,
          v.string(input.program ?? old.program, "Ngành học", 120, 0),
          v.option(input.theme ?? old.theme, "Giao diện", ["light", "dark"]),
          v.option(
            input.reminderDays ?? old.reminderDays,
            "Mốc nhắc việc",
            [1, 3, 7],
          ),
          v.boolean(
            input.notificationsEnabled ?? old.notificationsEnabled,
            "Thông báo",
          ),
          id,
        );
        return profile(id);
      });
    },
    async changePassword(
      id: number,
      input: Record<string, unknown>,
      req: Request,
      res: Response,
    ) {
      const old = await db.get<{ password_hash: string }>(
        "SELECT password_hash FROM credentials WHERE student_id=?",
        id,
      );
      if (!old) v.reject("Tài khoản này dùng Google và chưa có mật khẩu UniPlan.", 409);
      const success = throttle(req, "password:" + id);
      const next = v.password(input.newPassword);
      if (
        !(await matches(
          v.password(input.currentPassword, 1),
          old.password_hash,
        ))
      )
        v.reject("Mật khẩu hiện tại không đúng.");
      const encoded = await hashPassword(next);
      const result = await transaction(db, async () => {
        await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', id);
        const change = await db.run(
          "UPDATE credentials SET password_hash=? WHERE student_id=? AND password_hash=?",
          encoded,
          id,
          old.password_hash,
        );
        if (!change.changes)
          v.reject("Mật khẩu đã thay đổi. Vui lòng đăng nhập lại.", 409);
        await db.run("DELETE FROM sessions WHERE student_id=?", id);
        await db.run("DELETE FROM account_tokens WHERE student_id=? AND purpose IN ('reset','change')", id);
        return newSession(id, res, false);
      });
      success();
      return result;
    },
  };
}
