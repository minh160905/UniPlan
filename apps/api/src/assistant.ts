import { z } from "zod";
import type { CalendarItem, Deadline } from "@uniplan/contracts";
import type { createPlanner } from "./planner.js";
import { localDay, shiftDay } from "./storage.js";
import { reject } from "./validation.js";

/**
 * Local chatbot: answers questions about the signed-in student's timetable and deadlines.
 * Approach: context stuffing. The API reads only this account's data (same planner functions
 * the UI uses), writes it as plain text into the system prompt, and asks a local Ollama model.
 * The model never touches the database and cannot change anything.
 */
export const assistantChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(12)
    .refine((list) => list.at(-1)?.role === "user", "Tin nhắn cuối phải của người dùng."),
});

export interface AssistantOptions {
  ollamaUrl: string;
  model: string;
}

type Planner = ReturnType<typeof createPlanner>;
const weekdays = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const priorityLabel = { low: "thấp", medium: "trung bình", high: "cao" } as const;
const statusLabel = {
  pending: "chưa làm",
  in_progress: "đang làm",
  completed: "đã xong",
  overdue: "QUÁ HẠN",
} as const;
const eventLabel = { exam: "thi", review: "ôn tập", consultation: "tư vấn", workshop: "workshop" } as const;

// "2026-12-15T09:30" -> "Thứ 3 15/12 09:30"
const when = (value: string) => {
  const [day, time = ""] = value.split("T");
  const [y, m, d] = day.split("-");
  const weekday = weekdays[new Date(day + "T00:00Z").getUTCDay()];
  return `${weekday} ${d}/${m}/${y} ${time.slice(0, 5)}`.trim();
};
const deadlineLine = (d: Deadline) =>
  `- ${d.title} | ${d.subjectName} | hạn ${when(d.due)} | ưu tiên ${priorityLabel[d.priority]} | ` +
  `${statusLabel[d.status]} ${d.progress}% | ~${d.estimatedHours}h | điểm ${d.score}`;
const PAST_DAYS = 1, NEXT_DAYS = 14, MAX_OVERDUE = 10;

export async function buildContext(planner: Planner, uid: number) {
  const today = localDay();
  const items: CalendarItem[] = await planner.calendar(
    uid,
    new URLSearchParams({ from: shiftDay(today, -PAST_DAYS), to: shiftDay(today, NEXT_DAYS) }),
  );
  const overdue = await planner.listDeadlines(uid, new URLSearchParams({ status: "overdue" }));
  const classes: string[] = [];
  const events: string[] = [];
  const deadlines = new Map<number, Deadline>();
  for (const item of items) {
    if (item.category === "class") {
      const note = item.exception
        ? item.exception.action === "cancel"
          ? " (NGHỈ HỌC buổi này)"
          : ` (lịch đã đổi: ${item.exception.action === "makeup" ? "học bù" : "dời giờ"})`
        : "";
      classes.push(
        `- ${when(item.start)}–${item.end.slice(11, 16)} | ${item.title} | ${item.location || "chưa có phòng"} | ${item.delivery}${note}`,
      );
    } else if (item.category === "event")
      events.push(
        `- ${when(item.start)}–${item.end.slice(11, 16)} | ${eventLabel[item.kind]}: ${item.title} | môn ${item.subjectName} | ${item.location || ""}`,
      );
    else deadlines.set(item.id, item);
  }
  // Keep the prompt small: it is re-read on every question (~2 ms/token on a 27B model).
  const late = [...overdue].sort((a, b) => b.score - a.score);
  const upcoming = [...deadlines.values()]
    .filter((d) => d.status !== "completed" && d.status !== "overdue")
    .sort((a, b) => a.due.localeCompare(b.due));
  const done = [...deadlines.values()].filter((d) => d.status === "completed").length;
  const top = [...late, ...upcoming].sort((a, b) => b.score - a.score).slice(0, 5);
  // LLMs miscount long lists, so the code counts and the model only reads the numbers.
  const summary: string[] = [];
  const weekday = new Date(today + "T00:00Z").getUTCDay() || 7;
  const weekEnd = shiftDay(today, 7 - weekday);
  const nextWeekEnd = shiftDay(weekEnd, 7);
  const count = (from: string, to: string) => upcoming.filter((d) => d.due.slice(0, 10) >= from && d.due.slice(0, 10) <= to).length;
  for (let i = 0; i <= NEXT_DAYS; i++) {
    const day = shiftDay(today, i);
    const onDay = (start: string) => start.slice(0, 10) === day;
    const c = items.filter((x) => x.category === "class" && onDay(x.start) && x.exception?.action !== "cancel").length;
    const e = items.filter((x) => x.category === "event" && onDay(x.start)).length;
    summary.push(`- ${when(day)}: ${c} buổi học, ${e} sự kiện, ${count(day, day)} deadline chưa xong`);
  }
  summary.push(`- Tuần này (đến hết ${when(weekEnd)}): ${count(today, weekEnd)} deadline chưa xong, chưa tính ${late.length} bài quá hạn`);
  summary.push(`- Tuần sau (${when(shiftDay(weekEnd, 1))} – ${when(nextWeekEnd)}): ${count(shiftDay(weekEnd, 1), nextWeekEnd)} deadline chưa xong`);
  return [
    `Hôm nay: ${when(today)} (giờ Việt Nam). Lịch từ ${when(shiftDay(today, -PAST_DAYS))} đến ${when(shiftDay(today, NEXT_DAYS))}.`,
    `\n## Tóm tắt theo ngày (SỐ ĐÃ ĐẾM SẴN, dùng đúng các số này)\n${summary.join("\n")}`,
    `\n## Lịch học (${classes.length} buổi)\n${classes.join("\n") || "(không có)"}`,
    `\n## Sự kiện: thi, ôn tập, tư vấn (${events.length})\n${events.join("\n") || "(không có)"}`,
    `\n## Deadline chưa xong sắp tới (${upcoming.length}, theo hạn)\n${upcoming.map(deadlineLine).join("\n") || "(không có)"}`,
    `\n## Deadline QUÁ HẠN (${late.length} bài${late.length > MAX_OVERDUE ? `, liệt kê ${MAX_OVERDUE} bài điểm cao nhất` : ""})\n${late.slice(0, MAX_OVERDUE).map(deadlineLine).join("\n") || "(không có)"}`,
    `\nĐã hoàn thành ${done} deadline trong khoảng lịch trên.`,
    `\n## Nên làm trước (điểm ưu tiên cao nhất)\n${top.map(deadlineLine).join("\n") || "(không có)"}`,
  ].join("\n");
}

const systemPrompt = (context: string) => `Bạn là trợ lý học tập của UniPlan, trả lời bằng tiếng Việt, ngắn gọn, thân thiện.
Trả lời tối đa khoảng 120 từ. Chỉ dựa vào DỮ LIỆU bên dưới (lịch học, sự kiện, deadline của chính sinh viên này).
- Nếu dữ liệu không có thông tin được hỏi, nói rõ là không thấy trong UniPlan; không bịa.
- Khi nhắc deadline, ghi tên, môn và hạn (thứ, ngày, giờ); không chép nguyên dòng dữ liệu. Có thể dùng gạch đầu dòng.
- Khi nói số lượng, LUÔN lấy từ mục "Tóm tắt theo ngày", không tự đếm.
- Nếu có hơn 6 mục: nêu tổng số, đếm theo ngày, rồi chỉ liệt kê 5 mục gấp hoặc quan trọng nhất.
- Câu hỏi ngoài khoảng lịch đã cho: nói rằng trợ lý chỉ xem được từ ${PAST_DAYS} ngày trước đến ${NEXT_DAYS} ngày tới.
- "Điểm ưu tiên" = mức ưu tiên×3 + độ khẩn cấp×2 + (100−tiến độ)/20 + min(3, giờ ước tính×(100−tiến độ)/400); càng cao càng nên làm trước.
- Bạn chỉ đọc dữ liệu, không thể thêm/sửa/xóa. Nếu được yêu cầu thay đổi, hướng dẫn thao tác trên giao diện.

DỮ LIỆU:
${context}`;

async function ollama(
  { ollamaUrl, model }: AssistantOptions,
  messages: { role: string; content: string }[],
  maxTokens: number,
) {
  let response: Response;
  try {
    response = await fetch(new URL("/api/chat", ollamaUrl), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        keep_alive: "30m",
        // Same system prompt on every call -> Ollama reuses its cached prefix (prompt read ~0.2 s).
        options: { temperature: 0.2, num_ctx: 8192, num_predict: maxTokens },
        messages,
      }),
    });
  } catch {
    reject(`Không kết nối được Ollama tại ${ollamaUrl}. Hãy mở Ollama trên máy.`, 503);
  }
  if (!response.ok) reject(`Ollama trả lỗi ${response.status}: ${(await response.text()).slice(0, 200)}`, 502);
  return (await response.json()) as { message?: { content?: string }; total_duration?: number };
}

/** Called when the chat panel opens: the model reads this account's context ahead of the first question. */
export async function warm(planner: Planner, uid: number, options: AssistantOptions) {
  const context = await buildContext(planner, uid);
  await ollama(options, [{ role: "system", content: systemPrompt(context) }, { role: "user", content: "." }], 1);
  return { ready: true };
}

export async function chat(
  planner: Planner,
  uid: number,
  input: z.infer<typeof assistantChatSchema>,
  options: AssistantOptions,
) {
  const { model } = options;
  const context = await buildContext(planner, uid);
  const data = await ollama(options, [{ role: "system", content: systemPrompt(context) }, ...input.messages], 1000);
  return {
    reply: data.message?.content?.trim() || "(mô hình không trả lời)",
    model,
    seconds: Math.round((data.total_duration ?? 0) / 1e8) / 10,
  };
}
