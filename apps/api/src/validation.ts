import { z } from "zod";
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "INVALID_REQUEST",
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
  }
}
export function reject(message: string, status = 400): never {
  throw new ApiError(status, message);
}
function parse<T extends z.ZodType>(
  schema: T,
  input: unknown,
  message: string,
): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) reject(message);
  return result.data;
}
export const records = (value: unknown, label: string, max = 50): unknown[] =>
  parse(
    z.array(z.unknown()).max(max),
    value,
    `${label} phải là danh sách tối đa ${max} mục.`,
  );
export const object = (value: unknown): Record<string, unknown> =>
  parse(
    z.record(z.string(), z.unknown()),
    value,
    "Dữ liệu phải là một đối tượng JSON.",
  );
export function string(
  value: unknown,
  label: string,
  max: number,
  min = 1,
): string {
  return parse(
    z
      .string()
      .max(max)
      .refine((s) => s.trim().length >= min)
      .transform((s) => s.trim()),
    value,
    `${label} phải có từ ${min} đến ${max} ký tự.`,
  );
}
export function option<const T extends string | number>(
  value: unknown,
  label: string,
  choices: readonly T[],
): T {
  return parse(
    z.custom<T>((input) => choices.some((choice) => choice === input)),
    value,
    `${label} không hợp lệ.`,
  );
}
export function number(
  value: unknown,
  label: string,
  min: number,
  max: number,
  integer = true,
): number {
  return parse(
    z
      .number()
      .finite()
      .min(min)
      .max(max)
      .refine((n) => !integer || Number.isInteger(n)),
    value,
    `${label} phải nằm trong khoảng ${min}–${max}.`,
  );
}
export const boolean = (value: unknown, label: string): boolean =>
  parse(z.boolean(), value, `${label} không hợp lệ.`);
export function id(value: unknown): number {
  if (!/^\d+$/.test(String(value))) reject("Mã bản ghi không hợp lệ.");
  return number(Number(value), "Mã bản ghi", 1, Number.MAX_SAFE_INTEGER);
}
export function email(value: unknown): string {
  const s = string(value, "Email", 254).toLowerCase();
  return parse(z.email(), s, "Địa chỉ email không hợp lệ.");
}
export const password = (value: unknown, min = 8): string =>
  parse(
    z.string().min(min).max(128),
    value,
    `Mật khẩu phải có từ ${min} đến 128 ký tự.`,
  );
export function date(value: unknown): string {
  const s = parse(
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    value,
    "Ngày phải có định dạng YYYY-MM-DD.",
  );
  const d = new Date(s + "T00:00:00Z");
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== s)
    reject("Ngày không hợp lệ.");
  return s;
}
export const time = (value: unknown): string =>
  parse(
    z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    value,
    "Giờ phải có định dạng HH:mm.",
  );
export function dateTime(value: unknown): string {
  const s = parse(
    z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/,
      ),
    value,
    "Ngày giờ không hợp lệ.",
  );
  date(s.slice(0, 10));
  time(s.slice(11, 16));
  const d = new Date(/[Z+-]/.test(s.slice(16)) ? s : s + "+07:00");
  if (!Number.isFinite(+d)) reject("Ngày giờ không hợp lệ.");
  return d.toISOString();
}
export function link(value: unknown): string | null {
  if (value == null || value === "") return null;
  const s = string(value, "Liên kết tài liệu", 2048);
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    reject("Liên kết tài liệu không hợp lệ.");
  }
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    reject("Liên kết tài liệu phải dùng HTTP hoặc HTTPS.");
  return u.href;
}
