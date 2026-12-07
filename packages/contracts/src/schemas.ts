import { z } from "zod";
const text = (max: number) => z.string().max(max);
export const trashRestoreSchema = z.object({ planHash: z.string().regex(/^[a-f0-9]{64}$/) });
export const accountLinkTokenSchema = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) });
export const emailRequestSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) });
export const emailChangeSchema = emailRequestSchema.extend({ currentPassword: z.string().max(128).optional() });
export const resetPasswordSchema = accountLinkTokenSchema.extend({ newPassword: z.string().min(8).max(128) });
export const anonymousAuthPaths = ['/auth/register', '/auth/login', '/auth/google', '/auth/request-reset', '/auth/reset-password', '/auth/confirm-email'];
export const classExceptionChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('cancel') }),
  z.object({
    action: z.enum(['move', 'makeup']),
    date: z.string().length(10),
    start: z.string().length(5),
    end: z.string().length(5),
    location: z.string().max(250),
  }),
]);
export const classExceptionRequestSchema = z.object({
  originalDate: z.string().length(10),
  slotStart: z.string().length(5),
  change: classExceptionChangeSchema.nullable(),
  allowConflict: z.boolean().optional(),
});
export const registerSchema = z.object({
  name: text(100).trim().min(1),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8).max(128),
  program: text(120).optional(),
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(128),
  remember: z.boolean().optional(),
});
export const googleLoginSchema = z.object({
  credential: z.string().min(1).max(16000),
  remember: z.boolean().optional(),
});
export const profileSchema = z.object({
  name: text(100).optional(),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)).optional(),
  program: text(120).optional(),
  theme: z.enum(["light", "dark"]).optional(),
  reminderDays: z.union([z.literal(1), z.literal(3), z.literal(7)]).optional(),
  notificationsEnabled: z.boolean().optional(),
});
export const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});
export const semesterSchema = z
  .object({
    name: text(120),
    start: text(10),
    end: text(10),
    state: z.enum(["current", "upcoming", "archived"]),
  })
  .partial();
const slot = z.object({
  weekday: z.number().int().min(1).max(7),
  start: text(5),
  end: text(5),
  delivery: z.enum(["campus", "online", "hybrid"]).optional(),
  location: text(250).optional(),
});
export const subjectSchema = z
  .object({
    semesterId: z.number().int().positive(),
    code: text(40),
    name: text(120),
    lecturer: text(120),
    location: text(250),
    color: text(7),
    note: text(2000),
    slots: z.array(slot).max(20),
  })
  .partial();
export const checklistItemSchema = z.object({
  text: text(180),
  done: z.boolean().optional(),
});
export const checklistSchema = z.object({
  checklist: z.array(checklistItemSchema).max(50),
});
export const deadlineSchema = z
  .object({
    subjectId: text(120),
    title: text(200),
    description: text(4000),
    type: z.enum(["assignment", "project", "quiz", "exam", "presentation"]),
    dueAt: text(40),
    priority: z.enum(["low", "medium", "high"]),
    progress: z.number().int().min(0).max(100),
    estimatedHours: z.number().min(0.25).max(500),
    reminderDays: z.union([z.literal(1), z.literal(3), z.literal(7)]),
    resourceUrl: text(2048).nullable(),
    checklist: z.array(checklistItemSchema).max(50),
  })
  .partial();
export const statusSchema = z.object({
  status: z.enum(["pending", "in_progress", "completed"]),
  progress: z.number().int().min(1).max(99).optional(),
});
export const DEADLINE_BATCH_LIMIT = 50;
export const deadlineBulkSchema = z.object({
  records: z.array(z.object({ id: z.number().int().positive().max(2147483647), version: z.number().int().positive().max(2147483647) }))
    .min(1).max(DEADLINE_BATCH_LIMIT),
  change: z.discriminatedUnion('action', [
    z.object({ action: z.literal('complete') }),
    z.object({ action: z.literal('reopen') }),
    z.object({ action: z.literal('priority'), priority: z.enum(['low', 'medium', 'high']) }),
  ]),
});
export const deadlineWeeklySchema = z.object({
  template: deadlineSchema.extend({ subjectId: text(120), title: text(200), dueAt: text(40) }),
  until: z.string().length(10),
});
export const deadlineWeeklyCreateSchema = deadlineWeeklySchema.extend({
  requestId: z.uuid(),
  dueDates: z.array(text(40)).min(2).max(DEADLINE_BATCH_LIMIT),
});
export const eventSchema = z
  .object({
    subjectId: text(120),
    title: text(170),
    kind: z.enum(["exam", "review", "consultation", "workshop"]),
    startAt: text(40),
    endAt: text(40),
    location: text(250),
  })
  .partial();
export const legacySchema = z.object({
  deadlines: z.array(z.record(z.string(), z.unknown())).min(1).max(1000),
  subjects: z.array(z.record(z.string(), z.unknown())).max(50),
});
export const csrfSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
