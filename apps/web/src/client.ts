import type { Semester, ReminderDays } from "@uniplan/contracts";
import type { ApiOptions } from "./ui-types";
import { csrfSchema } from "@uniplan/contracts";

let sessionEpoch = 0;
let csrf: string | null = null;
let pendingCsrf: Promise<string> | null = null;
export const sessionRevision = () => sessionEpoch;
export function clearSessionToken() {
  sessionEpoch++;
  csrf = null;
  pendingCsrf = null;
}
async function csrfToken(signal?: AbortSignal): Promise<string> {
  if (csrf) return csrf;
  if (pendingCsrf) return pendingCsrf;
  const epoch = sessionEpoch;
  const request = (async () => {
    let response: Response;
    try {
      response = await fetch("/api/auth/csrf", {
        credentials: "same-origin",
        signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      throw new RequestError("Không kết nối được với máy chủ UniPlan.", 0);
    }
    if (epoch !== sessionEpoch)
      throw new DOMException("Session changed", "AbortError");
    if (!response.ok) {
      if (response.status === 401) {
        clearSessionToken();
        window.dispatchEvent(new Event("uniplan:unauthenticated"));
      }
      throw new RequestError("Vui lòng đăng nhập lại.", response.status);
    }
    const parsed = csrfSchema.safeParse(await response.json());
    if (epoch !== sessionEpoch)
      throw new DOMException("Session changed", "AbortError");
    if (!parsed.success)
      throw new RequestError("Máy chủ UniPlan chưa sẵn sàng.", 502);
    csrf = parsed.data.token;
    return csrf;
  })();
  pendingCsrf = request;
  try {
    return await request;
  } finally {
    if (pendingCsrf === request) pendingCsrf = null;
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Đã xảy ra lỗi. Vui lòng thử lại.";
export function optionValue<K extends string>(
  options: Record<K, string>,
  value: string,
): K {
  if (!Object.hasOwn(options, value)) throw new Error("Lựa chọn không hợp lệ.");
  return value as K;
}
export function reminderDays(value: string): ReminderDays {
  const days = Number(value);
  if (days !== 1 && days !== 3 && days !== 7)
    throw new Error("Mốc nhắc việc không hợp lệ.");
  return days;
}

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors: Record<string, string[]> = {},
    public readonly code?: string,
  ) {
    super(message);
  }
}

export async function api<T = void>(
  path: string,
  { method = "GET", data, signal, version }: ApiOptions = {},
): Promise<T> {
  const epoch = sessionEpoch;
  const headers: Record<string, string> =
    data === undefined ? {} : { "Content-Type": "application/json" };
  if (version !== undefined) headers['X-Record-Version'] = String(version);
  if (
    !["GET", "HEAD"].includes(method) &&
    !["/auth/register", "/auth/login", "/auth/google"].includes(path)
  ) {
    headers["X-CSRF-Token"] = await csrfToken(signal);
    if (epoch !== sessionEpoch)
      throw new DOMException("Session changed", "AbortError");
  }
  let response;
  try {
    response = await fetch("/api" + path, {
      method,
      signal,
      credentials: "same-origin",
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new RequestError("Không kết nối được với máy chủ UniPlan.", 0);
  }
  if (epoch !== sessionEpoch)
    throw new DOMException("Session changed", "AbortError");
  if (response.status === 204) {
    if (path === "/auth/logout") clearSessionToken();
    return undefined as T;
  }
  const json: unknown = response.headers
    .get("Content-Type")
    ?.includes("application/json")
    ? await response.json()
    : null;
  if (epoch !== sessionEpoch)
    throw new DOMException("Session changed", "AbortError");
  if (!response.ok || json === null) {
    if (
      response.status === 401 &&
      !path.startsWith("/auth/") &&
      epoch === sessionEpoch
    ) {
      clearSessionToken();
      window.dispatchEvent(new Event("uniplan:unauthenticated"));
    }
    throw new RequestError(
      isRecord(json) && typeof json.message === "string"
        ? json.message
        : "Máy chủ UniPlan chưa sẵn sàng.",
      response.status,
      isRecord(json) && isRecord(json.fieldErrors)
        ? Object.fromEntries(
            Object.entries(json.fieldErrors).filter(
              (entry): entry is [string, string[]] =>
                Array.isArray(entry[1]) &&
                entry[1].every((item) => typeof item === "string"),
            ),
          )
        : {},
      isRecord(json) && typeof json.code === 'string' ? json.code : undefined,
    );
  }
  if (["/auth/register", "/auth/login", "/auth/google", "/users/me/password"].includes(path))
    clearSessionToken();
  // Public DTO boundary; request schemas and CSRF responses use shared Zod schemas.
  return json as T;
}

export const param = (
  path: string,
  filters: Record<string, string | number | boolean | null | undefined>,
) => {
  const query = new URLSearchParams(
    Object.entries(filters)
      .filter(([, value]) => value !== "" && value != null)
      .map(([key, value]) => [key, String(value)]),
  );
  return query.size ? `${path}?${query}` : path;
};
export const labels = {
  status: {
    pending: "Chưa làm",
    in_progress: "Đang làm",
    completed: "Hoàn thành",
    overdue: "Quá hạn",
  },
  type: {
    assignment: "Bài tập",
    project: "Đồ án",
    quiz: "Kiểm tra",
    exam: "Thi",
    presentation: "Thuyết trình",
  },
  priority: { low: "Thấp", medium: "Trung bình", high: "Cao" },
  state: { current: "Hiện tại", upcoming: "Sắp tới", archived: "Đã lưu trữ" },
  delivery: { campus: "Trực tiếp", online: "Trực tuyến", hybrid: "Kết hợp" },
  kind: {
    exam: "Lịch thi",
    review: "Ôn tập",
    consultation: "Tư vấn",
    workshop: "Workshop",
  },
};
export const percent = (done: number, total: number) =>
  total ? Math.round((done * 100) / total) : 0;
export const formatDate = (date?: string | null) =>
  date ? date.slice(0, 10).split("-").reverse().join("/") : "";
export const formatDateTime = (date?: string | null) =>
  date ? `${formatDate(date)} · ${date.slice(11, 16)}` : "";
export const today = () =>
  new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
export const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(date + "T00:00Z") + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
export const activeTerm = (terms: Semester[], selected: number | null) =>
  terms.find((term) => String(term.id) === String(selected)) ||
  terms.find((term) => term.state === "current") ||
  terms[0];
