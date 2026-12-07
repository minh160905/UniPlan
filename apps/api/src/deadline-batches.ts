import { createHash } from 'node:crypto';
import { DEADLINE_BATCH_LIMIT, deadlineBulkSchema, deadlineWeeklyCreateSchema, deadlineWeeklySchema } from '@uniplan/contracts';
import type { createPlanner } from './planner.js';
import { localTime, shiftDay, type Database } from './storage.js';
import * as v from './validation.js';

type Planner = ReturnType<typeof createPlanner>;

// These handlers run inside the API transaction that locks writes for this owner.
export async function updateDeadlineBatch(planner: Planner, uid: number, input: unknown) {
  const { records, change } = deadlineBulkSchema.parse(input);
  if (new Set(records.map(row => row.id)).size !== records.length) v.reject('Danh sách có deadline trùng.');
  const current = [];
  for (const record of records) {
    const item = await planner.deadline(uid, record.id);
    if (item.version !== record.version)
      throw new v.ApiError(409, 'Danh sách đã thay đổi. Hãy chọn lại deadline trước khi áp dụng.', 'RECORD_CONFLICT');
    current.push(item);
  }
  let updated = 0;
  for (const item of current) {
    if (change.action === 'priority') {
      if (item.priority === change.priority) continue;
      await planner.saveDeadline(uid, { priority: change.priority }, item);
    } else {
      const complete = change.action === 'complete';
      if (complete === (item.status === 'completed')) continue;
      await planner.changeStatus(uid, item.id, { status: complete ? 'completed' : 'pending' });
    }
    updated++;
  }
  return { updated, skipped: current.length - updated };
}

export async function previewWeeklyDeadlines(planner: Planner, uid: number, input: unknown) {
  const { template, until } = deadlineWeeklySchema.parse(input);
  v.string(template.title, 'Tiêu đề deadline', 200);
  v.link(template.resourceUrl);
  for (const step of template.checklist ?? []) v.string(step.text, 'Nội dung checklist', 180);
  const course = await planner.subject(uid, template.subjectId);
  const term = await planner.semester(uid, course.semesterId);
  const first = localTime(v.dateTime(template.dueAt));
  const start = first.slice(0, 10), end = v.date(until);
  if (start < term.start || end > term.end || end < start)
    v.reject('Khoảng lặp phải nằm trong học kỳ của môn học.');
  const dueDates = [];
  for (let day = start; day <= end; day = shiftDay(day, 7)) {
    if (dueDates.length === DEADLINE_BATCH_LIMIT) v.reject('Mỗi loạt tối đa 50 deadline.');
    dueDates.push(day + first.slice(10));
  }
  if (dueDates.length < 2) v.reject('Chọn ngày kết thúc đủ để tạo ít nhất hai deadline cách nhau một tuần.');
  return { dueDates };
}

export async function createWeeklyDeadlines(db: Database, planner: Planner, uid: number, input: unknown) {
  const { requestId, ...series } = deadlineWeeklyCreateSchema.parse(input);
  const fingerprint = createHash('sha256').update(JSON.stringify(series)).digest('hex');
  const previous = await db.get<{ fingerprint: string; count: number }>(
    'SELECT fingerprint,count FROM deadline_weekly_requests WHERE student_id=? AND request_id=?', uid, requestId,
  );
  if (previous) {
    if (previous.fingerprint !== fingerprint) v.reject('Mã yêu cầu đã được dùng cho loạt deadline khác.', 409);
    return { count: previous.count };
  }
  const { dueDates } = await previewWeeklyDeadlines(planner, uid, series);
  if (dueDates.length !== series.dueDates.length || dueDates.some((due, i) => due !== series.dueDates[i]))
    throw new v.ApiError(409, 'Danh sách hạn nộp đã thay đổi. Hãy xem trước lại.', 'WEEKLY_PREVIEW_CHANGED');
  const checklist = (series.template.checklist ?? []).map(step => ({ text: step.text, done: false }));
  for (const dueAt of dueDates) await planner.saveDeadline(uid, { ...series.template, dueAt, checklist, progress: 0 });
  await db.run('INSERT INTO deadline_weekly_requests(student_id,request_id,fingerprint,count) VALUES (?,?,?,?)', uid, requestId, fingerprint, dueDates.length);
  return { count: dueDates.length };
}
