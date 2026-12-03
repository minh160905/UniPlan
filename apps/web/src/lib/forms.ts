import { z } from "zod";
import {
  registerSchema,
  loginSchema,
  profileSchema,
  passwordSchema,
  semesterSchema,
  subjectSchema,
  deadlineSchema,
  eventSchema,
  checklistSchema,
} from "@uniplan/contracts";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import type { RecordType } from "../ui-types";
import { errorMessage, RequestError } from "../client";

z.config(z.locales.vi());
const required = (max: number) =>
  z.string().trim().min(1, "Vui lòng nhập thông tin.").max(max);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày phải có định dạng YYYY-MM-DD.")
  .refine((value) => {
    const parsed = new Date(value + "T00:00:00Z");
    return (
      Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value
    );
  }, "Ngày không hợp lệ.");
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Giờ phải có định dạng HH:mm.");
const datetime = z
  .string()
  .refine(
    (value) =>
      date.safeParse(value.slice(0, 10)).success &&
      time.safeParse(value.slice(11, 16)).success &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value),
    "Ngày giờ không hợp lệ.",
  );
const resourceUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    if (!value.trim()) return true;
    try {
      const url = new URL(value);
      return (
        ["http:", "https:"].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, "Liên kết tài liệu phải dùng HTTP hoặc HTTPS.");
const slotDraft = z.object({
  weekday: z.number(),
  start: z.string(),
  end: z.string(),
  delivery: z.enum(["campus", "online", "hybrid"]),
  location: z.string(),
});
export const recordDraft = z.object({
  name: z.string(),
  start: z.string(),
  end: z.string(),
  state: z.string(),
  semesterId: z.union([z.number(), z.literal("")]),
  code: z.string(),
  lecturer: z.string(),
  location: z.string(),
  color: z.string(),
  note: z.string(),
  slots: z.array(slotDraft),
  subjectId: z.string(),
  title: z.string(),
  type: z.string(),
  dueAt: z.string(),
  priority: z.string(),
  progress: z.number(),
  estimatedHours: z.number(),
  reminderDays: z.number(),
  description: z.string(),
  resourceUrl: z.string(),
  kind: z.string(),
  startAt: z.string(),
  endAt: z.string(),
});
export type RecordForm = z.infer<typeof recordDraft>;
export const recordFields = {
  semesters: ["name", "start", "end", "state"],
  subjects: [
    "semesterId",
    "name",
    "code",
    "lecturer",
    "location",
    "color",
    "note",
    "slots",
  ],
  deadlines: [
    "subjectId",
    "title",
    "type",
    "dueAt",
    "priority",
    "progress",
    "estimatedHours",
    "reminderDays",
    "description",
    "resourceUrl",
  ],
  events: ["subjectId", "title", "kind", "startAt", "endAt", "location"],
} as const;
export const recordSchemas = {
  semesters: semesterSchema
    .required()
    .extend({ name: required(120), start: date, end: date })
    .refine((value) => value.end >= value.start, {
      path: ["end"],
      message: "Ngày kết thúc phải từ ngày bắt đầu trở đi.",
    }),
  subjects: subjectSchema
    .required()
    .extend({
      name: required(120),
      code: required(40),
      color: z.string().regex(/^#[a-f0-9]{6}$/i, "Màu môn học không hợp lệ."),
      slots: z
        .array(
          slotDraft.extend({
            weekday: z.number().int().min(1).max(7),
            start: time,
            end: time,
            location: z.string().max(250),
          }),
        )
        .max(20),
    })
    .superRefine((value, context) => {
      value.slots.forEach((slot, index) => {
        if (slot.end <= slot.start)
          context.addIssue({
            code: "custom",
            path: ["slots", index, "end"],
            message: "Giờ kết thúc phải sau giờ bắt đầu.",
          });
        if (
          value.slots
            .slice(0, index)
            .some(
              (other) =>
                other.weekday === slot.weekday &&
                slot.start < other.end &&
                other.start < slot.end,
            )
        )
          context.addIssue({
            code: "custom",
            path: ["slots", index, "start"],
            message: "Buổi học trùng giờ với một buổi khác trong môn này.",
          });
      });
    }),
  deadlines: deadlineSchema
    .omit({ checklist: true })
    .required()
    .extend({
      subjectId: required(120),
      title: required(200),
      dueAt: datetime,
      resourceUrl,
    }),
  events: eventSchema
    .required()
    .extend({
      subjectId: required(120),
      title: required(170),
      startAt: datetime,
      endAt: datetime,
    })
    .refine((value) => value.endAt > value.startAt, {
      path: ["endAt"],
      message: "Thời điểm kết thúc phải sau thời điểm bắt đầu.",
    }),
};
export function recordPayload(type: RecordType, form: RecordForm) {
  return Object.fromEntries(recordFields[type].map((key) => [key, form[key]]));
}
export function recordFormSchema(type: RecordType) {
  return recordDraft.superRefine((draft, context) => {
    const checked = recordSchemas[type].safeParse(recordPayload(type, draft));
    if (!checked.success)
      for (const issue of checked.error.issues)
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
  });
}
export const authDraft = z.object({
  name: z.string(),
  program: z.string(),
  email: z.string(),
  password: z.string(),
  remember: z.boolean(),
});
export type AuthForm = z.infer<typeof authDraft>;
export function authFormSchema(register: boolean) {
  return authDraft.superRefine((draft, context) => {
    const checked = (register ? registerSchema : loginSchema).safeParse(draft);
    if (!checked.success)
      for (const issue of checked.error.issues)
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
  });
}
export const profileDraft = z.object({
  name: z.string(),
  email: z.string(),
  program: z.string(),
  currentPassword: z.string(),
  newPassword: z.string(),
});
export type ProfileForm = z.infer<typeof profileDraft>;
export function profileFormSchema(password: boolean) {
  return profileDraft.superRefine((draft, context) => {
    const checked = (
      password ? passwordSchema : profileSchema.extend({ name: required(100) })
    ).safeParse(draft);
    if (!checked.success)
      for (const issue of checked.error.issues)
        context.addIssue({
          code: "custom",
          path: issue.path,
          message: issue.message,
        });
  });
}
export const checklistFormSchema = checklistSchema.extend({
  checklist: z
    .array(z.object({ text: required(180), done: z.boolean() }))
    .max(50),
});
export const stepFormSchema = z.object({ text: required(180) });
export function serverErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
) {
  if (error instanceof RequestError)
    for (const [field, messages] of Object.entries(error.fieldErrors)) {
      if (field !== "_form" && messages[0])
        setError(field as Path<T>, { type: "server", message: messages[0] });
    }
  setError("root.server", { type: "server", message: errorMessage(error) });
}
