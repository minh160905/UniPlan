import { createHash, randomUUID } from 'node:crypto';
import type { TrashEntry, TrashPreview } from '@uniplan/contracts';
import type { Database } from './storage.js';
import { ApiError, reject } from './validation.js';

type Kind = TrashEntry['kind'];
type Row = Record<string, string | number | boolean | null>;
const tables = ['semesters', 'subjects', 'class_slots', 'class_exceptions', 'deadlines', 'checklist_items', 'calendar_events', 'notification_reads'] as const;
type Table = typeof tables[number];
type Graph = Record<Table, Row[]>;
const rootTable = (kind: Kind) => kind === 'events' ? 'calendar_events' : kind;

export async function archiveDeletion(db: Database, uid: number, kind: Kind, id: string) {
  const rows = (table: Table, condition: string, value: string) => db.all<{ row: Row }>(
    `SELECT to_jsonb(t) AS row FROM ${table} t WHERE ${condition}`, uid, value,
  ).then(result => result.map(entry => entry.row));
  const root = (await rows(rootTable(kind), 't.student_id=? AND t.id=?', id))[0];
  if (!root) reject('Không tìm thấy bản ghi.', 404);
  const graph: Graph = {
    semesters: [], subjects: [], class_slots: [], class_exceptions: [],
    deadlines: [], checklist_items: [], calendar_events: [], notification_reads: [],
  };
  graph[rootTable(kind)] = [root];
  if (kind === 'semesters') graph.subjects = await rows('subjects', 't.student_id=? AND t.semester_id=?', id);
  if (kind === 'subjects' || kind === 'semesters') {
    const filter = kind === 'subjects' ? 't.subject_id' : 't.semester_id';
    graph.deadlines = await rows('deadlines', `t.student_id=? AND ${filter}=?`, id);
    graph.calendar_events = await rows('calendar_events', `t.student_id=? AND ${filter}=?`, id);
    const parent = kind === 'subjects' ? 's.id' : 's.semester_id';
    for (const table of ['class_slots', 'class_exceptions'] as const)
      graph[table] = await rows(table, `t.subject_id IN (SELECT s.id FROM subjects s WHERE s.student_id=? AND ${parent}=?)`, id);
  }
  if (kind !== 'events') {
    const parent = kind === 'semesters' ? 'd.semester_id' : kind === 'subjects' ? 'd.subject_id' : 'd.id';
    for (const table of ['checklist_items', 'notification_reads'] as const)
      graph[table] = await rows(table, `t.deadline_id IN (SELECT d.id FROM deadlines d WHERE d.student_id=? AND ${parent}=?)`, id);
  }
  await db.run('INSERT INTO trash_entries(id,student_id,kind,title,graph) VALUES (?,?,?,?,?::jsonb)',
    randomUUID(), uid, kind, String(root.name ?? root.title), JSON.stringify(graph));
}

export function trashList(db: Database, uid: number) {
  return db.all<TrashEntry>(`
    SELECT id,kind,title,deleted_at AS "deletedAt",
      jsonb_build_object('subjects', jsonb_array_length(graph->'subjects'), 'classSlots', jsonb_array_length(graph->'class_slots'),
        'deadlines', jsonb_array_length(graph->'deadlines'), 'events', jsonb_array_length(graph->'calendar_events')) AS counts
    FROM trash_entries WHERE student_id=? ORDER BY deleted_at DESC,id DESC`, uid);
}

async function restorePlan(db: Database, uid: number, id: string) {
  const entry = await db.get<{ graph: Graph; kind: Kind }>('SELECT graph,kind FROM trash_entries WHERE student_id=? AND id=?', uid, id);
  if (!entry) reject('Không tìm thấy mục trong thùng rác.', 404);
  const { graph, kind } = entry;
  const details: string[] = [];
  const term = graph.semesters[0];
  if (term) {
    const existing = await db.all<{ name: string; state: string }>('SELECT name,state FROM semesters WHERE student_id=?', uid);
    const names = new Set(existing.map(row => row.name));
    const original = String(term.name);
    for (let n = 2; names.has(String(term.name)); n++) {
      const suffix = ` (khôi phục ${n})`;
      term.name = original.slice(0, 120 - suffix.length) + suffix;
    }
    if (term.name !== original) details.push(`Tên học kỳ mới: ${term.name}.`);
    if (term.state === 'current' && existing.some(row => row.state === 'current')) {
      term.state = 'upcoming';
      details.push('Giữ học kỳ hiện tại đang dùng. Học kỳ khôi phục sẽ ở trạng thái Sắp tới.');
    }
  } else {
    const root = graph[rootTable(kind)][0];
    const semesterId = Number(root.semester_id);
    const parent = await db.get<{ start: string; end: string }>(
      'SELECT start_date AS start,end_date AS end FROM semesters WHERE student_id=? AND id=?', uid, semesterId,
    );
    if (!parent) reject('Hãy khôi phục học kỳ chứa mục này trước.', 409);
    if (kind === 'subjects') {
      const subject = graph.subjects[0];
      const codes = new Set((await db.all<{ code: string }>('SELECT code FROM subjects WHERE student_id=? AND semester_id=?', uid, semesterId)).map(row => row.code));
      const original = String(subject.code);
      for (let n = 2; codes.has(String(subject.code)); n++) {
        const suffix = `-KP${n}`;
        subject.code = original.slice(0, 40 - suffix.length) + suffix;
      }
      if (subject.code !== original) details.push(`Mã môn mới: ${subject.code}.`);
      const outside = graph.class_exceptions.some(row => {
        const original = String(row.original_date);
        const change = row.change as unknown as { date?: string };
        return [original, change.date].some(date => date && (date < parent.start || date > parent.end));
      });
      if (outside) reject('Khoảng ngày học kỳ đã thay đổi. Hãy mở rộng học kỳ để chứa các buổi đã đổi lịch rồi thử lại.', 409);
    } else if (!await db.get('SELECT 1 FROM subjects WHERE student_id=? AND semester_id=? AND id=?', uid, semesterId, String(root.subject_id))) {
      reject('Hãy khôi phục môn học chứa mục này trước.', 409);
    }
  }
  const planHash = createHash('sha256').update(JSON.stringify(graph)).digest('hex');
  return { details, planHash, graph };
}

export async function previewTrash(db: Database, uid: number, id: string): Promise<TrashPreview> {
  const { planHash, details } = await restorePlan(db, uid, id);
  return { planHash, details };
}

export async function restoreTrash(db: Database, uid: number, id: string, expectedHash: string) {
  const plan = await restorePlan(db, uid, id);
  if (plan.planHash !== expectedHash) throw new ApiError(409, 'Phương án đã thay đổi. Hãy xem trước lại.', 'TRASH_PREVIEW_CHANGED');
  for (const table of tables) {
    const rows = plan.graph[table];
    if (!rows.length) continue;
    for (const row of rows) if (typeof row.version === 'number') row.version++;
    await db.run(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(NULL::${table}, ?::jsonb)`, JSON.stringify(rows));
  }
  await db.run('DELETE FROM trash_entries WHERE student_id=? AND id=?', uid, id);
}
