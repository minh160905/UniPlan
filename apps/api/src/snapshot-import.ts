import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SNAPSHOT_MAX_BYTES, snapshotSchema, type Snapshot, type SnapshotCounts, type SnapshotPreview, type SnapshotReceipt, type SnapshotSemesterPlan } from '@uniplan/contracts';
import { snapshotImports } from './db/schema.js';
import { transaction, type Database } from './storage.js';
import type { createPlanner } from './planner.js';
import * as v from './validation.js';
import { storeClassException, validateClassException } from './class-exceptions.js';
type Planner = ReturnType<typeof createPlanner>;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
function invalid(path: string, message: string): never {
  throw new v.ApiError(400, message, 'SNAPSHOT_INVALID', { [path]: [message] });
}
function unique<T extends { id: string | number }>(rows: T[], label: string) {
  const result = new Map<T['id'], T>();
  rows.forEach((row, index) => {
    if (result.has(row.id)) invalid(`${label}.${index}.id`, 'Tệp có mã bản ghi trùng nhau.');
    result.set(row.id, row);
  });
  return result;
}
const ordered = <T extends { id: string | number }>(rows: T[]) => rows.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function validateSnapshot(value: unknown) {
  const source = snapshotSchema.parse(value);
  if (Buffer.byteLength(JSON.stringify(source)) > SNAPSHOT_MAX_BYTES) throw new v.ApiError(413, 'Tệp sao lưu vượt quá 5 MB.', 'SNAPSHOT_TOO_LARGE');
  const exportedAt = v.dateTime(source.exportedAt);
  const semesters = ordered(source.semesters.map((row, index) => {
    const start = v.date(row.start), end = v.date(row.end);
    if (end < start) invalid(`semesters.${index}.end`, `Học kỳ số ${index + 1}: ngày kết thúc trước ngày bắt đầu.`);
    return { ...row, name: v.string(row.name, 'Tên học kỳ', 120), start, end };
  }));
  const terms = unique(semesters, 'semesters');
  if (!terms.size) invalid('semesters', 'Tệp không có dữ liệu học tập để phục hồi.');
  if (semesters.filter(row => row.state === 'current').length > 1) invalid('semesters', 'Tệp có nhiều hơn một học kỳ hiện tại.');
  const codes = new Set<string>();
  const subjects = ordered(source.subjects.map((row, index) => {
    if (!terms.has(row.semesterId)) invalid(`subjects.${index}.semesterId`, `Môn học số ${index + 1}: không tìm thấy học kỳ trong tệp.`);
    const code = v.string(row.code, 'Mã môn học', 40).toUpperCase();
    const key = JSON.stringify([row.semesterId, code]);
    if (codes.has(key)) invalid(`subjects.${index}.code`, `Môn học số ${index + 1}: mã môn bị trùng trong cùng học kỳ.`);
    codes.add(key);
    if (!/^#[0-9a-f]{6}$/i.test(row.color)) invalid(`subjects.${index}.color`, 'Màu môn học không hợp lệ.');
    const slots = row.slots.map(slot => {
      const start = v.time(slot.start), end = v.time(slot.end);
      if (end <= start) invalid(`subjects.${index}.slots`, `Môn học số ${index + 1}: giờ kết thúc buổi học phải sau giờ bắt đầu.`);
      return { weekday: slot.weekday, start, end, delivery: slot.delivery ?? 'campus', location: v.string(slot.location ?? row.location, 'Vị trí buổi học', 250, 0) };
    }).sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
    if (slots.some((slot, i) => i > 0 && slots[i - 1].weekday === slot.weekday && slots[i - 1].end > slot.start))
      invalid(`subjects.${index}.slots`, `Môn học số ${index + 1}: các buổi học bị trùng giờ.`);
    return { ...row, code, name: v.string(row.name, 'Tên môn học', 120), lecturer: v.string(row.lecturer, 'Giảng viên', 120, 0), location: v.string(row.location, 'Vị trí', 250, 0), note: v.string(row.note, 'Ghi chú', 2000, 0), slots };
  }));
  const courses = unique(subjects, 'subjects');
  const checkScope = (row: { subjectId: string; semesterId: number }, path: string, label: string) => {
    const course = courses.get(row.subjectId);
    if (!course || course.semesterId !== row.semesterId) invalid(path, `${label}: môn học và học kỳ không khớp trong tệp.`);
  };
  const deadlines = ordered(source.deadlines.map((row, index) => {
    checkScope(row, `deadlines.${index}.subjectId`, `Deadline số ${index + 1}`);
    const checklist = row.checklist.map(step => ({ text: v.string(step.text, 'Bước checklist', 180), done: step.done }));
    if (checklist.length && row.progress !== Math.round(100 * checklist.filter(step => step.done).length / checklist.length))
      invalid(`deadlines.${index}.progress`, `Deadline số ${index + 1}: tiến độ không khớp checklist.`);
    const completedAt = row.completedAt === null ? null : v.dateTime(row.completedAt);
    if ((row.progress === 100) !== (completedAt !== null)) invalid(`deadlines.${index}.completedAt`, `Deadline số ${index + 1}: tiến độ và ngày hoàn thành không khớp.`);
    return { ...row, title: v.string(row.title, 'Tiêu đề deadline', 200), description: v.string(row.description, 'Mô tả', 4000, 0), dueAt: v.dateTime(row.dueAt), resourceUrl: v.link(row.resourceUrl), completedAt, checklist };
  }));
  unique(deadlines, 'deadlines');
  const events = ordered(source.events.map((row, index) => {
    checkScope(row, `events.${index}.subjectId`, `Sự kiện số ${index + 1}`);
    const startAt = v.dateTime(row.startAt), endAt = v.dateTime(row.endAt);
    if (endAt <= startAt) invalid(`events.${index}.endAt`, `Sự kiện số ${index + 1}: thời điểm kết thúc phải sau bắt đầu.`);
    return { ...row, title: v.string(row.title, 'Tên sự kiện', 170), location: v.string(row.location, 'Vị trí sự kiện', 250, 0), startAt, endAt };
  }));
  unique(events, 'events');
  const exceptionKeys = new Set<string>();
  const classExceptions = (source.classExceptions ?? []).map((row, index) => {
    const course = courses.get(row.subjectId);
    if (!course) invalid(`classExceptions.${index}.subjectId`, 'Thay đổi lịch không tham chiếu môn học trong tệp.');
    const term = terms.get(course.semesterId)!;
    try { validateClassException(row, term, course.slots); }
    catch (error) {
      if (!(error instanceof v.ApiError)) throw error;
      invalid(`classExceptions.${index}`, error.message);
    }
    const key = JSON.stringify([row.subjectId, row.originalDate, row.slotStart]);
    if (exceptionKeys.has(key)) invalid(`classExceptions.${index}`, 'Tệp có thay đổi trùng cho cùng một buổi học.');
    exceptionKeys.add(key);
    return row;
  }).sort((a, b) => a.subjectId.localeCompare(b.subjectId) || a.originalDate.localeCompare(b.originalDate) || a.slotStart.localeCompare(b.slotStart));
  const graph = { semesters, subjects, deadlines, events, ...(classExceptions.length ? { classExceptions } : {}) };
  const counts: SnapshotCounts = {
    semesters: semesters.length, subjects: subjects.length,
    classSlots: subjects.reduce((sum, row) => sum + row.slots.length, 0),
    deadlines: deadlines.length, checklistItems: deadlines.reduce((sum, row) => sum + row.checklist.length, 0), events: events.length,
  };
  // File formatting, exportedAt, profile and derived DTO metadata do not bypass duplicate detection.
  return { graph, counts, exportedAt, fingerprint: hash(JSON.stringify(graph)) };
}

async function planImport(planner: Planner, uid: number, source: ReturnType<typeof validateSnapshot>) {
  const existing = await planner.semesters(uid);
  const names = new Set(existing.map(row => row.name));
  const hasCurrent = existing.some(row => row.state === 'current');
  const warnings: string[] = [];
  if (source.graph.classExceptions?.length)
    warnings.push(`Khôi phục thêm ${source.graph.classExceptions.length} thay đổi theo buổi học.`);
  const semesters: SnapshotSemesterPlan[] = source.graph.semesters.map(row => {
    let name = row.name, serial = 2;
    while (names.has(name)) {
      const suffix = ` (nhập ${serial++})`;
      name = row.name.slice(0, 120 - suffix.length) + suffix;
    }
    names.add(name);
    if (name !== row.name) warnings.push(`Đổi tên “${row.name}” thành “${name}” để tránh trùng học kỳ.`);
    const state = row.state === 'current' && hasCurrent ? 'upcoming' : row.state;
    if (state !== row.state) warnings.push(`Giữ học kỳ hiện tại đang dùng; “${name}” sẽ được nhập ở trạng thái Sắp tới.`);
    return { sourceId: row.id, sourceName: row.name, name, state };
  });
  return { semesters, warnings, fingerprint: hash(JSON.stringify(semesters)) };
}
async function rejectDuplicate(db: Database, uid: number, fingerprint: string) {
  if (await db.get('SELECT 1 FROM snapshot_imports WHERE student_id=? AND snapshot_hash=?', uid, fingerprint))
    throw new v.ApiError(409, 'Bản sao lưu này đã được nhập vào tài khoản. Không nhập lại để tránh tạo trùng dữ liệu.', 'SNAPSHOT_ALREADY_IMPORTED');
}
export async function previewSnapshot(db: Database, planner: Planner, uid: number, snapshot: Snapshot): Promise<SnapshotPreview> {
  const source = validateSnapshot(snapshot);
  return transaction(db, async () => {
    await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', uid);
    await rejectDuplicate(db, uid, source.fingerprint);
    const plan = await planImport(planner, uid, source);
    const previewToken = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 600_000).toISOString();
    await db.run('DELETE FROM snapshot_previews WHERE expires_at<=?', new Date().toISOString());
    await db.run('INSERT INTO snapshot_previews VALUES(?,?,?,?,?)', hash(previewToken), uid, source.fingerprint, plan.fingerprint, expiresAt);
    return { previewToken, expiresAt, exportedAt: source.exportedAt, counts: source.counts, semesters: plan.semesters, warnings: plan.warnings };
  });
}
export async function restoreSnapshot(db: Database, planner: Planner, uid: number, snapshot: Snapshot, previewToken: string): Promise<SnapshotReceipt> {
  const source = validateSnapshot(snapshot);
  return transaction(db, async () => {
    await db.get('SELECT id FROM students WHERE id=? FOR UPDATE', uid);
    await rejectDuplicate(db, uid, source.fingerprint);
    const preview = await db.get<{ snapshot_hash: string; plan_hash: string }>(
      'SELECT snapshot_hash,plan_hash FROM snapshot_previews WHERE token_hash=? AND student_id=? AND expires_at>?', hash(previewToken), uid, new Date().toISOString(),
    );
    if (!preview) throw new v.ApiError(409, 'Bước xem trước đã hết hạn hoặc không hợp lệ. Vui lòng xem trước lại.', 'SNAPSHOT_PREVIEW_INVALID');
    const plan = await planImport(planner, uid, source);
    if (preview.snapshot_hash !== source.fingerprint || preview.plan_hash !== plan.fingerprint)
      throw new v.ApiError(409, 'Tệp hoặc dữ liệu học kỳ đã thay đổi. Vui lòng xem trước lại trước khi phục hồi.', 'SNAPSHOT_PREVIEW_STALE');
    await db.run('DELETE FROM snapshot_previews WHERE token_hash=? AND student_id=?', hash(previewToken), uid);
    const terms = new Map<number, number>(), courses = new Map<string, string>();
    for (const row of source.graph.semesters) {
      const target = plan.semesters.find(term => term.sourceId === row.id)!;
      const created = await planner.saveSemester(uid, { ...row, name: target.name, state: target.state });
      terms.set(row.id, created.id);
    }
    for (const row of source.graph.subjects) {
      const created = await planner.saveSubject(uid, { ...row, semesterId: terms.get(row.semesterId) });
      courses.set(row.id, created.id);
    }
    for (const row of source.graph.deadlines) {
      const created = await planner.saveDeadline(uid, { ...row, subjectId: courses.get(row.subjectId) });
      if (row.completedAt) await db.run('UPDATE deadlines SET completed_at=? WHERE student_id=? AND id=?', row.completedAt, uid, created.id);
    }
    for (const row of source.graph.events) await planner.saveEvent(uid, { ...row, subjectId: courses.get(row.subjectId) });
    for (const row of source.graph.classExceptions ?? [])
      await storeClassException(db, courses.get(row.subjectId)!, row.originalDate, row.slotStart, row.change);
    const receipt: SnapshotReceipt = { id: randomUUID(), importedAt: new Date().toISOString(), exportedAt: source.exportedAt, counts: source.counts };
    await db.queries.insert(snapshotImports).values({ id: receipt.id, student_id: uid, snapshot_hash: source.fingerprint, exported_at: receipt.exportedAt, imported_at: receipt.importedAt, counts: receipt.counts });
    return receipt;
  });
}
export async function snapshotHistory(db: Database, uid: number): Promise<SnapshotReceipt[]> {
  return db.all<SnapshotReceipt>('SELECT id,imported_at AS "importedAt",exported_at AS "exportedAt",counts FROM snapshot_imports WHERE student_id=? ORDER BY imported_at DESC,id DESC LIMIT 20', uid);
}
