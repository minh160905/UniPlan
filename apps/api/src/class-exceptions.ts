import { classExceptionRequestSchema, type ClassExceptionChange, type ClassSlot } from '@uniplan/contracts';
import type { Database } from './storage.js';
import * as v from './validation.js';
import type { createPlanner } from './planner.js';

export interface ClassException {
  subjectId: string;
  originalDate: string;
  slotStart: string;
  change: ClassExceptionChange;
}

export function weekday(date: string) {
  return new Date(date + 'T00:00Z').getUTCDay() || 7;
}

export function listClassExceptions(db: Database, uid: number) {
  return db.all<ClassException>(`
    SELECT x.subject_id AS "subjectId",x.original_date AS "originalDate",x.slot_start AS "slotStart",x.change
    FROM class_exceptions x JOIN subjects s ON s.id=x.subject_id
    WHERE s.student_id=? ORDER BY x.subject_id,x.original_date,x.slot_start`, uid);
}

export function validateClassException(
  input: Pick<ClassException, 'originalDate' | 'slotStart'> & { change: ClassExceptionChange | null },
  term: { start: string; end: string },
  slots: ClassSlot[],
) {
  const originalDate = v.date(input.originalDate);
  const slotStart = v.time(input.slotStart);
  const slot = slots.find(row => row.weekday === weekday(originalDate) && row.start === slotStart);
  if (!slot || originalDate < term.start || originalDate > term.end)
    throw new v.ApiError(409, 'Buổi học gốc không còn trong lịch tuần. Hãy tải lại lịch.', 'CLASS_ORIGIN_CHANGED');
  const change = input.change;
  if (!change || change.action === 'cancel') return { originalDate, slotStart, slot, change };
  const date = v.date(change.date), start = v.time(change.start), end = v.time(change.end);
  if (date < term.start || date > term.end) v.reject('Ngày học thay thế phải nằm trong học kỳ.');
  if (end <= start) v.reject('Giờ kết thúc phải sau giờ bắt đầu.');
  return { originalDate, slotStart, slot, change: { ...change, date, start, end, location: change.location.trim() } };
}

export function storeClassException(db: Database, subjectId: string, originalDate: string, slotStart: string, change: ClassExceptionChange) {
  return db.run(`INSERT INTO class_exceptions (subject_id,weekday,slot_start,original_date,change)
    VALUES (?,?,?,?,?::jsonb) ON CONFLICT (subject_id,weekday,slot_start,original_date)
    DO UPDATE SET change=excluded.change`, subjectId, weekday(originalDate), slotStart, originalDate, JSON.stringify(change));
}

export async function updateClassException(db: Database, planner: ReturnType<typeof createPlanner>, uid: number, subjectId: string, input: unknown) {
  const request = classExceptionRequestSchema.parse(input);
  const subject = await planner.subject(uid, subjectId);
  const term = await planner.semester(uid, subject.semesterId);
  const { originalDate, slotStart, slot, change } = validateClassException(request, term, subject.slots);
  if (change?.action !== 'cancel') {
    const date = change?.date ?? originalDate;
    const start = date + 'T' + (change?.start ?? slot.start);
    const end = date + 'T' + (change?.end ?? slot.end);
    const entries = await planner.calendar(uid, new URLSearchParams({ from: date, to: date }));
    const conflicts = entries.filter(item =>
      item.category !== 'deadline' && item.start < end && item.end > start &&
      (item.category !== 'class' || (item.exception?.action !== 'cancel' &&
        !(item.subjectId === subjectId && item.originalDate === originalDate && item.slotStart === slotStart))),
    );
    if (conflicts.length && !request.allowConflict)
      throw new v.ApiError(409, 'Trùng giờ với: ' + conflicts.slice(0, 3).map(item => item.title).join(', ') + '. Bạn có thể xác nhận để lưu.', 'CLASS_TIME_CONFLICT');
  }
  if (change) await storeClassException(db, subjectId, originalDate, slotStart, change);
  else await db.run('DELETE FROM class_exceptions WHERE subject_id=? AND weekday=? AND slot_start=? AND original_date=?', subjectId, weekday(originalDate), slotStart, originalDate);
  await db.run('UPDATE subjects SET version=version WHERE student_id=? AND id=?', uid, subjectId);
}
