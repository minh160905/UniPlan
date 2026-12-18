import express from "express";
import type {
  Request,
  Response,
  RequestHandler,
  ErrorRequestHandler,
} from "express";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { ZodError, type ZodType } from "zod";
import {
  registerSchema,
  anonymousAuthPaths,
  accountLinkTokenSchema,
  emailRequestSchema,
  emailChangeSchema,
  resetPasswordSchema,
  loginSchema,
  googleLoginSchema,
  SNAPSHOT_MAX_BYTES,
  snapshotPreviewSchema,
  snapshotRestoreSchema,
  profileSchema,
  passwordSchema,
  semesterSchema,
  subjectSchema,
  deadlineSchema,
  trashRestoreSchema,
  deadlineBulkSchema,
  deadlineWeeklySchema,
  deadlineWeeklyCreateSchema,
  eventSchema,
  statusSchema,
  checklistSchema,
  classExceptionRequestSchema,
  legacySchema,
} from "@uniplan/contracts";
import { createAuth } from "./auth.js";
import { createGoogleAuth, type GoogleVerifier } from "./google-auth.js";
import { createPlanner } from "./planner.js";
import { importBrowser, importDemo } from "./imports.js";
import { previewSnapshot, restoreSnapshot, snapshotHistory } from './snapshot-import.js';
import { exportData, markReminders, reminders, statistics } from "./reports.js";
import { type Database, transaction } from "./storage.js";
import { ApiError, object, reject } from "./validation.js";
import { updateClassException } from './class-exceptions.js';
import { createWeeklyDeadlines, previewWeeklyDeadlines, updateDeadlineBatch } from './deadline-batches.js';
import { archiveDeletion, previewTrash, restoreTrash, trashList } from './trash.js';
import { createAccountEmail, type AccountMail } from './account-email.js';
import { assistantChatSchema, chat, warm, type AssistantOptions } from './assistant.js';
interface Options {
  database: Database;
  seed?: string;
  dist?: string;
  secureCookie?: boolean;
  origins?: string[];
  trustProxy?: false | "loopback";
  googleClientId?: string;
  googleVerifier?: GoogleVerifier;
  accountMail?: AccountMail;
  assistant?: AssistantOptions;
}
interface Context {
  uid: number;
  req: Request;
  res: Response;
  input: Record<string, unknown>;
  query: URLSearchParams;
  id: string;
}
export function createApp({
  database: db,
  seed = fileURLToPath(
    new URL("../../../database/uniplan-demo.sqlite", import.meta.url),
  ),
  dist = fileURLToPath(new URL("../../web/dist/", import.meta.url)),
  secureCookie = false,
  origins = [],
  trustProxy = false,
  googleClientId = '',
  googleVerifier,
  accountMail,
  assistant = { ollamaUrl: 'http://127.0.0.1:11434', model: 'qwen3.6:27b' },
}: Options) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", trustProxy);
  const email = createAccountEmail(db, accountMail);
  const auth = createAuth(db, secureCookie, email.enabled),
    planner = createPlanner(db);
  const google = createGoogleAuth(db, auth, { clientId: googleClientId, secureCookie, verify: googleVerifier });
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
    });
    next();
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!["GET", "HEAD"].includes(req.method)) {
      const expected = `${secureCookie ? "https" : "http"}://${req.headers.host}`;
      if (
        (req.headers.origin &&
          !(origins.length ? origins : [expected]).includes(
            req.headers.origin,
          )) ||
        req.headers["sec-fetch-site"] === "cross-site"
      )
        return next(new ApiError(403, "Yêu cầu từ trang web khác bị từ chối."));
    }
    next();
  });
  function route(
    method: "get" | "post" | "patch" | "put" | "delete",
    path: string,
    handler: (ctx: Context) => unknown | Promise<unknown>,
    options: {
      publicRoute?: boolean;
      status?: number;
      body?: ZodType;
      max?: string;
    } = {},
  ) {
    const handle: RequestHandler = async (req, res) => {
      const session = await auth.session(req);
      if (!session && !options.publicRoute) reject("Vui lòng đăng nhập.", 401);
      if (
        session &&
        !["GET", "HEAD"].includes(req.method) &&
        !anonymousAuthPaths.includes(path)
      ) {
        const supplied = req.headers["x-csrf-token"];
        const actual = session.csrf_token;
        if (
          typeof supplied !== "string" ||
          !/^([a-f0-9]{64})$/.test(supplied) ||
          !timingSafeEqual(Buffer.from(supplied), Buffer.from(actual))
        )
          reject("Phiên xác nhận không hợp lệ. Vui lòng tải lại trang.", 403);
      }
      const input = options.body ? object(options.body.parse(req.body)) : {};
      const ctx: Context = {
        uid: session?.id ?? 0,
        req,
        res,
        input,
        query: new URL(req.originalUrl, "http://localhost").searchParams,
        id: String(req.params.id ?? ""),
      };
      const planning =
        session &&
        !["GET", "HEAD"].includes(req.method) &&
        !path.startsWith("/auth/") &&
        !path.startsWith("/users/") &&
        // Read-only and slow (waits for the local LLM): must not hold the account's write lock.
        !path.startsWith("/assistant/");
      const result = planning
        ? await transaction(db, async () => {
            await db.get(
              "SELECT id FROM students WHERE id=? FOR UPDATE",
              ctx.uid,
            );
            return handler(ctx);
          })
        : await handler(ctx);
      if (!res.headersSent) {
        if (options.status === 204) res.status(204).end();
        else res.status(options.status ?? 200).json(result);
      }
    };
    const middleware: RequestHandler[] = [];
    if (options.body) {
      middleware.push(
        (req, _res, next) => {
          /^application\/json(?:\s*;|$)/i.test(
            req.headers["content-type"] ?? "",
          )
            ? next()
            : next(new ApiError(415, "Gửi dữ liệu dưới dạng JSON."));
        },
        express.json({ limit: options.max ?? "96kb", strict: true }),
      );
    }
    app[method]("/api" + path, ...middleware, handle);
  }
  function checkVersion(req: Request, current: { version: number }) {
    const supplied = req.get('X-Record-Version');
    if (!supplied) throw new ApiError(428, 'Vui lòng tải bản mới trước khi lưu hoặc xóa.', 'VERSION_REQUIRED');
    if (!/^[1-9]\d*$/.test(supplied) || !Number.isSafeInteger(Number(supplied)))
      throw new ApiError(400, 'Phiên bản bản ghi không hợp lệ.', 'VERSION_INVALID');
    if (Number(supplied) !== current.version)
      throw new ApiError(409, 'Bản ghi đã thay đổi ở nơi khác. Bản nháp vẫn được giữ; hãy kiểm tra bản mới trước khi lưu.', 'RECORD_CONFLICT');
  }
  function crud<T extends { version: number }>(
    path: string,
    list: (uid: number, query: URLSearchParams) => Promise<object[]>,
    detail: (uid: number, id: string) => Promise<T>,
    save: (
      uid: number,
      input: Record<string, unknown>,
      current?: Partial<T>,
    ) => Promise<T>,
    remove: (uid: number, id: string) => Promise<unknown>,
    schema: ZodType,
  ) {
    route("get", path, ({ uid, query }) => list(uid, query));
    route("post", path, ({ uid, input }) => save(uid, input), {
      status: 201,
      body: schema,
    });
    route("get", path + "/:id", ({ uid, id }) => detail(uid, id));
    for (const method of ["patch", "put"] as const)
      route(
        method,
        path + "/:id",
        async ({ uid, id, input, req }) => {
          const current = await detail(uid, id);
          checkVersion(req, current);
          return save(uid, input, current);
        },
        { body: schema },
      );
    route("delete", path + "/:id", async ({ uid, id, req }) => {
      checkVersion(req, await detail(uid, id));
      const kind = path.slice(1);
      if (kind === 'semesters' || kind === 'subjects' || kind === 'deadlines' || kind === 'events')
        await archiveDeletion(db, uid, kind, id);
      return remove(uid, id);
    }, {
      status: 204,
    });
  }
  route("get", "/health", () => ({ status: "ok" }), { publicRoute: true });
  route(
    "get",
    "/ready",
    async () => {
      try {
        await db.get("SELECT id FROM students LIMIT 1");
        return { status: "ready" };
      } catch {
        reject("Database chưa sẵn sàng.", 503);
      }
    },
    { publicRoute: true },
  );
  route(
    "post",
    "/auth/register",
    async ({ input, req, res }) => {
      const profile = await auth.register(input, req, res);
      if (email.enabled) void email.verify(profile.id).catch(() => console.error('Registration email delivery failed'));
      return profile;
    },
    { publicRoute: true, status: 201, body: registerSchema },
  );
  route(
    "post",
    "/auth/login",
    ({ input, req, res }) => auth.login(input, req, res),
    { publicRoute: true, body: loginSchema },
  );
  route('get', '/auth/google/config', ({ req, res }) => google.configuration(req, res), { publicRoute: true });
  route('post', '/auth/google', ({ input, req, res }) => google.authenticate(input, req, res), { publicRoute: true, body: googleLoginSchema });
  route('get', '/users/me/auth-methods', ({ uid }) => google.methods(uid));
  route('get', '/users/me/email', ({ uid }) => email.settings(uid));
  route('post', '/users/me/email/verify', async ({ uid, req }) => {
    auth.throttle(req, 'verify:' + uid);
    await email.verify(uid);
  }, { status: 204 });
  route('post', '/users/me/email/change', ({ uid, input, req }) => {
    auth.throttle(req, 'email-change:' + uid);
    return transaction(db, async () => {
      await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', uid);
      const values = emailChangeSchema.parse(input);
      await auth.requireCurrentPassword(uid, values.currentPassword);
      await email.change(uid, values.email);
    });
  }, { body: emailChangeSchema, status: 204 });
  route('post', '/auth/request-reset', async ({ req, input }) => {
    auth.throttle(req, 'reset-request');
    await email.requestReset(emailRequestSchema.parse(input).email);
    return { accepted: true };
  }, { body: emailRequestSchema, publicRoute: true, status: 202 });
  route('post', '/auth/confirm-email', async ({ req, input }) => {
    auth.throttle(req, 'confirm-email');
    await email.confirm(accountLinkTokenSchema.parse(input).token);
  }, { body: accountLinkTokenSchema, publicRoute: true, status: 204 });
  route('post', '/auth/reset-password', async ({ req, input }) => {
    auth.throttle(req, 'reset-password');
    const { token, newPassword } = resetPasswordSchema.parse(input);
    await email.reset(token, newPassword);
  }, { body: resetPasswordSchema, publicRoute: true, status: 204 });
  route('post', '/users/me/google', ({ uid, input, req, res }) => google.authenticate(input, req, res, uid), { body: googleLoginSchema });
  route("post", "/auth/logout", ({ req, res }) => auth.logout(req, res), {
    publicRoute: true,
    status: 204,
  });
  route("get", "/auth/csrf", async ({ req }) => ({
    token: (await auth.session(req))?.csrf_token,
  }));
  route("get", "/users/me", ({ uid }) => auth.profile(uid));
  for (const method of ["patch", "put"] as const)
    route(method, "/users/me", ({ uid, input }) => auth.update(uid, input), {
      body: profileSchema,
    });
  route(
    "put",
    "/users/me/password",
    ({ uid, input, req, res }) => auth.changePassword(uid, input, req, res),
    { body: passwordSchema },
  );
  route('patch', '/deadlines/batch', ({ uid, input }) => updateDeadlineBatch(planner, uid, input), { body: deadlineBulkSchema });
  route('get', '/trash', ({ uid }) => trashList(db, uid));
  route('delete', '/trash/:id', async ({ uid, id }) => {
    const deleted = await db.run('DELETE FROM trash_entries WHERE student_id=? AND id=?', uid, id);
    if (!deleted.changes) reject('Không tìm thấy mục trong thùng rác.', 404);
  }, { status: 204 });
  route('get', '/trash/:id/preview', ({ uid, id }) => previewTrash(db, uid, id));
  route('post', '/trash/:id/restore', ({ uid, id, input }) => restoreTrash(db, uid, id, trashRestoreSchema.parse(input).planHash), {
    body: trashRestoreSchema, status: 204,
  });
  route('get', '/deletion-impact/:id', async ({ uid, id, query }) => {
    const kind = query.get('kind');
    if (kind !== 'subjects' && kind !== 'semesters') reject('Loại dữ liệu không hợp lệ.');
    if (kind === 'subjects') await planner.subject(uid, id);
    else await planner.semester(uid, id);
    const column = kind === 'subjects' ? 'id' : 'semester_id';
    return db.get(`WITH scope AS (SELECT id FROM subjects WHERE student_id=? AND ${column}=?)
      SELECT (SELECT count(*) FROM scope) AS subjects,
      (SELECT count(*) FROM class_slots WHERE subject_id IN (SELECT id FROM scope)) AS slots,
      (SELECT count(*) FROM deadlines WHERE subject_id IN (SELECT id FROM scope)) AS deadlines,
      (SELECT count(*) FROM calendar_events WHERE subject_id IN (SELECT id FROM scope)) AS events`, uid, id);
  });
  route('post', '/deadlines/weekly/preview', async ({ uid, input }) => ({
    ...await previewWeeklyDeadlines(planner, uid, input),
    requestId: randomUUID(),
  }), { body: deadlineWeeklySchema });
  route('post', '/deadlines/weekly', ({ uid, input }) => createWeeklyDeadlines(db, planner, uid, input), { body: deadlineWeeklyCreateSchema, status: 201 });
  crud(
    "/semesters",
    planner.semesters,
    planner.semester,
    planner.saveSemester,
    planner.deleteSemester,
    semesterSchema,
  );
  crud(
    "/subjects",
    planner.subjects,
    planner.subject,
    planner.saveSubject,
    planner.deleteSubject,
    subjectSchema,
  );
  crud(
    "/deadlines",
    planner.listDeadlines,
    planner.deadline,
    planner.saveDeadline,
    planner.deleteDeadline,
    deadlineSchema,
  );
  crud(
    "/events",
    planner.events,
    planner.event,
    planner.saveEvent,
    planner.deleteEvent,
    eventSchema,
  );
  route(
    "patch",
    "/deadlines/:id/status",
    async ({ uid, id, input, req }) => {
      checkVersion(req, await planner.deadline(uid, id));
      return planner.changeStatus(uid, id, input);
    },
    { body: statusSchema },
  );
  route(
    "put",
    "/deadlines/:id/checklist",
    async ({ uid, id, input, req }) => {
      checkVersion(req, await planner.deadline(uid, id));
      return planner.saveChecklist(uid, id, input);
    },
    { body: checklistSchema },
  );
  route(
    "post",
    "/deadlines/:id/duplicate",
    ({ uid, id }) => planner.duplicate(uid, id),
    { status: 201 },
  );
  route("get", "/calendar", ({ uid, query }) => planner.calendar(uid, query));
  route("post", "/assistant/warm", ({ uid }) => warm(planner, uid, assistant));
  route("post", "/assistant/chat", ({ uid, input }) => chat(planner, uid, assistantChatSchema.parse(input), assistant), { body: assistantChatSchema });
  route('put', '/class-exceptions/:id', async ({ uid, id, input, req }) => {
    checkVersion(req, await planner.subject(uid, id));
    await updateClassException(db, planner, uid, id, input);
  }, { body: classExceptionRequestSchema, status: 204 });
  route("get", "/statistics/overview", ({ uid, query }) =>
    statistics(planner, uid, query),
  );
  route("get", "/notifications", ({ uid }) => reminders(db, planner, uid));
  route("post", "/notifications/read", ({ uid }) =>
    markReminders(db, planner, uid),
  );
  route("post", "/notifications/:id/read", ({ uid, id }) =>
    markReminders(db, planner, uid, id),
  );
  route("get", "/imports", async ({ uid }) =>
    (
      await db.all<{ source: string }>(
        "SELECT source FROM imports WHERE student_id=? ORDER BY source",
        uid,
      )
    ).map((row) => row.source),
  );
  route("post", "/imports/demo", ({ uid }) => importDemo(db, uid, seed), {
    status: 201,
  });
  route(
    "post",
    "/imports/browser",
    ({ uid, input }) => importBrowser(db, planner, uid, input),
    { status: 201, body: legacySchema, max: "1mb" },
  );
  route('post', '/imports/snapshot/preview', ({ uid, input }) => previewSnapshot(db, planner, uid, snapshotPreviewSchema.parse(input).snapshot), {
    body: snapshotPreviewSchema, max: `${SNAPSHOT_MAX_BYTES + 1024}b`,
  });
  route('post', '/imports/snapshot', ({ uid, input }) => {
    const parsed = snapshotRestoreSchema.parse(input);
    return restoreSnapshot(db, planner, uid, parsed.snapshot, parsed.previewToken);
  }, { body: snapshotRestoreSchema, status: 201, max: `${SNAPSHOT_MAX_BYTES + 1024}b` });
  route('get', '/imports/snapshots', ({ uid }) => snapshotHistory(db, uid));
  for (const format of ["json", "csv", "ics"] as const)
    route("get", "/exports/" + format, async ({ uid, res }) => {
      const collect = async () => exportData(db, planner, uid, format, await auth.profile(uid));
      const file = format !== 'csv' ? await transaction(db, async () => {
        // All application planning/profile writes lock this owner row too.
        // Collect a consistent graph instead of mixing records across concurrent edits.
        await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', uid);
        return collect();
      }) : await collect();
      res
        .set({
          "Content-Type": file.type,
          "Content-Disposition": `attachment; filename="uniplan.${format}"`,
        })
        .send(file.body);
    });
  app.use("/api", (_req, _res, next) =>
    next(new ApiError(404, "Không tìm thấy API.")),
  );
  app.use(
    "/assets",
    express.static(resolve(dist, "assets"), {
      immutable: true,
      maxAge: "1y",
      fallthrough: false,
    }),
  );
  app.use((req, res, next) => {
    if (!["GET", "HEAD"].includes(req.method))
      return next(new ApiError(405, "Phương thức không được hỗ trợ."));
    if (/\.[a-z0-9]+$/i.test(req.path))
      return next(new ApiError(404, "Không tìm thấy tệp."));
    res.set("Cache-Control", "no-cache");
    res.sendFile(resolve(dist, "index.html"), (error) => {
      if (error)
        next(
          new ApiError(
            503,
            "Chưa có bản build frontend. Hãy chạy npm run build.",
          ),
        );
    });
  });
  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (error instanceof ApiError) {
      res
        .status(error.status)
        .json({
          message: error.message,
          code: error.code,
          ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        });
      return;
    }
    if (error instanceof ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of error.issues) {
        const key = issue.path.join(".") || "_form";
        (fields[key] ??= []).push(issue.message);
      }
      res
        .status(400)
        .json({
          message: "Dữ liệu không hợp lệ.",
          code: "VALIDATION_ERROR",
          fieldErrors: fields,
        });
      return;
    }
    let cause: unknown = error;
    for (
      let depth = 0;
      depth < 6 && cause && typeof cause === "object";
      depth++
    ) {
      if (
        "code" in cause &&
        ["23505", "23503", "23514"].includes(String(cause.code))
      ) {
        res
          .status(cause.code === "23514" ? 400 : 409)
          .json({
            message:
              cause.code === "23505"
                ? "Dữ liệu đã tồn tại."
                : "Dữ liệu tham chiếu không hợp lệ.",
          });
        return;
      }
      if (
        "status" in cause &&
        typeof cause.status === "number" &&
        [400, 404, 413, 415].includes(cause.status)
      ) {
        res
          .status(cause.status)
          .json({ message: "Yêu cầu hoặc dữ liệu không hợp lệ." });
        return;
      }
      cause = "cause" in cause ? cause.cause : null;
    }
    console.error(
      "Unhandled API error",
      error instanceof Error ? error.name : "unknown",
    );
    res.status(500).json({ message: "Máy chủ gặp lỗi. Vui lòng thử lại." });
  };
  app.use(errors);
  return createServer({ requestTimeout: 30000, headersTimeout: 10000 }, app);
}
