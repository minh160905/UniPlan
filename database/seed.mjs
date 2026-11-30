import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const calendarDay = 86_400_000;
const vietnamOffset = 7 * 3_600_000;
const localDate = (date) => new Date(date.getTime() + vietnamOffset).toISOString().slice(0, 10);
const reference = process.argv[2] ?? localDate(new Date());
const referenceTime = Date.parse(`${reference}T12:00:00+07:00`);
if (!Number.isFinite(referenceTime) || localDate(new Date(referenceTime)) !== reference) {
  throw new Error('Ngày tham chiếu phải có định dạng YYYY-MM-DD và là ngày hợp lệ.');
}

const outputDir = process.argv[3] ? resolve(process.argv[3]) : fileURLToPath(new URL('.', import.meta.url));
const databasePath = resolve(outputDir, 'uniplan-demo.sqlite');
const snapshotPath = resolve(outputDir, 'demo.json');
if ([databasePath, snapshotPath].some(existsSync)) {
  throw new Error('Đã có dữ liệu tại thư mục đích. Hãy chọn thư mục đầu ra khác.');
}

const students = [
  ['Nguyễn Minh', 'minh.nguyen', 'Công nghệ thông tin', 'web'],
  ['Trần Bảo Ngọc', 'ngoc.tran', 'Thiết kế đồ họa', 'design'],
  ['Lê Quốc Huy', 'huy.le', 'Khoa học dữ liệu', 'data'],
  ['Phạm Khánh Linh', 'linh.pham', 'Kinh tế', 'business'],
  ['Đỗ Anh Khoa', 'khoa.do', 'Truyền thông', 'design'],
  ['Vũ Thảo Vy', 'vy.vu', 'Hệ thống thông tin', 'data'],
  ['Bùi Đức Nam', 'nam.bui', 'Kỹ thuật phần mềm', 'web'],
  ['Hoàng Gia Hân', 'han.hoang', 'Quản trị kinh doanh', 'business'],
  ['Đặng Minh Châu', 'chau.dang', 'Thương mại điện tử', 'business'],
  ['Ngô Quang Phúc', 'phuc.ngo', 'Toán ứng dụng', 'data'],
  ['Lý Hà My', 'my.ly', 'Mỹ thuật số', 'design'],
  ['Dương Nhật Anh', 'anh.duong', 'An toàn thông tin', 'web'],
  ['Mai Phương Nhi', 'nhi.mai', 'Sinh viên mới', 'empty'],
  ['Phan Tiến Đạt', 'dat.phan', 'Công nghệ thông tin', 'schedule'],
];

const catalog = {
  web: [
    ['web', 'INT3306', 'Lập trình Web', 'React', 'REST API', 'Responsive và khả năng truy cập'],
    ['db', 'INT2207', 'Cơ sở dữ liệu', 'Chuẩn hóa dữ liệu', 'Truy vấn SQL', 'ERD và khóa ngoại'],
    ['ui', 'INT3120', 'Thiết kế UI/UX', 'Nghiên cứu người dùng', 'Prototype tương tác', 'Kiểm thử khả dụng'],
    ['algo', 'INT2210', 'Cấu trúc dữ liệu', 'Cây AVL', 'Đồ thị có trọng số', 'Độ phức tạp thuật toán'],
    ['net', 'INT2213', 'Mạng máy tính', 'Chia mạng con', 'Định tuyến', 'Phân tích gói tin'],
    ['os', 'INT2206', 'Hệ điều hành', 'Lập lịch tiến trình', 'Bộ nhớ ảo', 'Đồng bộ luồng'],
    ['mobile', 'INT3310', 'Lập trình di động', 'Điều hướng', 'Lưu trữ ngoại tuyến', 'Thông báo trong ứng dụng'],
  ],
  design: [
    ['visual', 'DES2101', 'Thiết kế thị giác', 'Bố cục', 'Hệ màu', 'Hệ thống nhận diện'],
    ['typo', 'DES2102', 'Typography', 'Phân cấp chữ', 'Chữ tiếng Việt', 'Dàn trang tạp chí'],
    ['photo', 'DES2104', 'Nhiếp ảnh', 'Ánh sáng tự nhiên', 'Chân dung', 'Ảnh phóng sự'],
    ['story', 'COM2203', 'Kể chuyện đa phương tiện', 'Storyboard', 'Kịch bản video', 'Âm thanh tại hiện trường'],
    ['motion', 'DES3101', 'Đồ họa chuyển động', 'Keyframe', 'Nhịp chuyển động', 'Video giới thiệu'],
    ['research', 'DES3102', 'Nghiên cứu thiết kế', 'Phỏng vấn', 'Sơ đồ hành trình', 'Thử nghiệm concept'],
  ],
  data: [
    ['stats', 'DAT2101', 'Xác suất thống kê', 'Ước lượng tham số', 'Phân phối chuẩn', 'Kiểm định giả thuyết'],
    ['py', 'DAT2201', 'Python cho dữ liệu', 'Làm sạch dữ liệu', 'Pandas', 'Tự động hóa báo cáo'],
    ['viz', 'DAT2301', 'Trực quan hóa dữ liệu', 'Chọn biểu đồ', 'Dashboard tương tác', 'Bản đồ theo tỉnh'],
    ['ml', 'DAT3101', 'Học máy', 'Hồi quy', 'Đánh giá mô hình', 'Phân cụm'],
    ['warehouse', 'DAT3102', 'Kho dữ liệu', 'Mô hình sao', 'ETL', 'Chất lượng dữ liệu'],
    ['linear', 'MAT2303', 'Đại số tuyến tính', 'Không gian vectơ', 'Trị riêng', 'Phân rã ma trận'],
  ],
  business: [
    ['econ', 'ECO2101', 'Kinh tế vi mô', 'Cung cầu', 'Co giãn giá', 'Cấu trúc thị trường'],
    ['mkt', 'BUS2102', 'Marketing căn bản', 'Phân khúc khách hàng', 'Định vị sản phẩm', 'Kế hoạch truyền thông'],
    ['accounting', 'BUS2201', 'Nguyên lý kế toán', 'Bút toán', 'Bảng cân đối', 'Dòng tiền'],
    ['ops', 'BUS2203', 'Quản trị vận hành', 'Tồn kho', 'Dự báo nhu cầu', 'Lập lịch sản xuất'],
    ['commerce', 'BUS3101', 'Thương mại điện tử', 'Giỏ hàng', 'Tỷ lệ chuyển đổi', 'Phân tích mua lại'],
    ['finance', 'BUS3102', 'Tài chính doanh nghiệp', 'Chi phí vốn', 'Dòng tiền chiết khấu', 'Phân tích độ nhạy'],
  ],
};

const assignments = [
  ['assignment', 'Bài tập thực hành', ['Đọc yêu cầu', 'Làm bài', 'Kiểm tra kết quả']],
  ['project', 'Đồ án giữa kỳ', ['Chốt phạm vi', 'Chia đầu việc', 'Thực hiện', 'Rà soát', 'Nộp báo cáo']],
  ['quiz', 'Kiểm tra ngắn', ['Tóm tắt lý thuyết', 'Luyện câu hỏi']],
  ['presentation', 'Thuyết trình nhóm', ['Lập dàn ý', 'Chuẩn bị slide', 'Tập nói', 'Chốt bản nộp']],
  ['assignment', 'Bài tập tình huống', ['Phân tích đề', 'Soạn phương án', 'Đối chiếu tiêu chí']],
  ['exam', 'Thi cuối kỳ', ['Lập đề cương', 'Ôn phần trọng tâm', 'Làm đề thử']],
  ['assignment', 'Phiếu tự đánh giá', []],
  ['project', 'Bản nháp báo cáo', ['Thu thập tài liệu', 'Viết nháp', 'Nhận góp ý']],
  ['quiz', 'Kiểm tra thực hành', []],
  ['presentation', 'Phản biện đề tài', ['Ghi các câu hỏi', 'Chuẩn bị minh chứng']],
];
const types = { assignment: 'Bài tập', project: 'Project', quiz: 'Kiểm tra', exam: 'Thi', presentation: 'Thuyết trình' };
const priorities = { low: 'Thấp', medium: 'Trung bình', high: 'Cao' };
const statuses = { completed: 'Hoàn thành', overdue: 'Quá hạn', in_progress: 'Đang làm', pending: 'Chưa làm' };
const colors = ['#6366f1', '#f59e0b', '#ec4899', '#10b981', '#0284c7', '#8b5cf6', '#e11d48'];
const teachers = ['ThS. Nguyễn Minh Anh', 'TS. Trần Đức Long', 'ThS. Lê Hoài Thu', 'TS. Phạm Quang Huy', 'ThS. Đặng Hà My'];
const eventKinds = ['review', 'consultation', 'workshop', 'exam'];
const eventTitles = ['Ôn tập', 'Tư vấn đề tài', 'Workshop', 'Thi thực hành'];
const reminderOptions = [1, 3, 7];
const day = (offset) => localDate(new Date(referenceTime + offset * calendarDay));
const at = (date, time) => new Date(`${date}T${time}:00+07:00`).toISOString();
const localDateTime = (iso) => new Date(Date.parse(iso) + vietnamOffset).toISOString().slice(0, 16);

const db = new DatabaseSync(':memory:');
try {
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const insertStudent = db.prepare('INSERT INTO students VALUES (?, ?, ?, ?, ?, ?, ?)');
  const insertSemester = db.prepare('INSERT INTO semesters VALUES (?, ?, ?, ?, ?, ?)');
  const insertSubject = db.prepare('INSERT INTO subjects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const insertSlot = db.prepare('INSERT INTO class_slots(subject_id, weekday, starts_at, ends_at, delivery, location) VALUES (?, ?, ?, ?, ?, ?)');
  const insertDeadline = db.prepare('INSERT INTO deadlines VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const insertCheck = db.prepare('INSERT INTO checklist_items VALUES (?, ?, ?, ?)');
  const insertEvent = db.prepare('INSERT INTO calendar_events(student_id, semester_id, subject_id, title, kind, starts_at, ends_at, location) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  let deadlineId = 0;
  let semesterId = 0;
  let demoSemesterId;

  db.exec('BEGIN');
  students.forEach(([name, email, program, track], studentIndex) => {
    const studentId = studentIndex + 1;
    insertStudent.run(studentId, name, `${email}@example.edu`, program, studentIndex % 3 ? 'light' : 'dark', reminderOptions[studentIndex % 3], Number(studentIndex % 5 !== 4));
    if (track === 'empty') return;

    const terms = track === 'schedule' ? [['current', 'Học kỳ hiện tại', -74, 29]] : [
      ['archived', 'Học kỳ đã lưu trữ', -229, -108],
      ['current', 'Học kỳ hiện tại', -74, 29],
      ['upcoming', 'Học kỳ sắp tới', 48, 149],
    ];

    terms.forEach(([state, termName, start, end], termIndex) => {
      const termId = ++semesterId;
      insertSemester.run(termId, studentId, termName, day(start), day(end), state);
      const demoTerm = studentId === 1 && state === 'current';
      if (demoTerm) demoSemesterId = termId;
      const courses = catalog[track === 'schedule' ? 'web' : track];
      const courseCount = track === 'schedule' ? 2 : demoTerm ? courses.length : state === 'upcoming' ? 3 + studentIndex % 3 : 5 + studentIndex % (courses.length - 4);

      courses.slice(0, courseCount).forEach(([key, code, label, ...topics], courseIndex) => {
        const subjectId = demoTerm ? key : `s${termId}-${key}`;
        const location = courseIndex % 3 === 2 ? 'Lớp trực tuyến' : `Phòng ${['A', 'B', 'Lab'][courseIndex % 3]}${201 + courseIndex * 12}`;
        const delivery = ['campus', 'hybrid', 'online'][courseIndex % 3];
        insertSubject.run(subjectId, studentId, termId, code, label, teachers[(courseIndex + studentIndex) % teachers.length], location, colors[courseIndex], topics.join(' • '));
        insertSlot.run(subjectId, 1 + courseIndex % 7, courseIndex % 2 ? '13:30' : '07:30', courseIndex % 2 ? '15:15' : '09:15', delivery, location);
        if (courseIndex % 2 === 0) insertSlot.run(subjectId, 1 + (courseIndex + 3) % 7, '09:30', '11:15', 'campus', 'Phòng thực hành B106');
        if (track === 'schedule') return;

        eventKinds.slice(0, 2 + courseIndex % 3).forEach((kind, eventIndex) => {
          const date = day(start + 3 + eventIndex * 9 + courseIndex);
          insertEvent.run(studentId, termId, subjectId, `${eventTitles[eventIndex]} · ${label}`, kind, at(date, '15:30'), at(date, '17:00'), location);
        });

        const offsetSet = state === 'current'
          ? [-28, -13, -7, -2, 0, 1, 3, 6, 12, 23]
          : state === 'archived'
            ? [7, 12, 24, 37, 48, 69, 81, 94, 102, 115].map((offset) => start + offset)
            : [3, 8, 15, 22].map((offset) => start + offset);
        const taskCount = state === 'upcoming' ? 2 + courseIndex % 3 : demoTerm ? offsetSet.length : 6 + (studentIndex + termIndex + courseIndex) % 5;
        offsetSet.slice(0, taskCount).forEach((offset, taskIndex) => {
          const id = ++deadlineId;
          const mix = studentIndex * 19 + courseIndex * 7 + taskIndex;
          const [type, template, checklist] = assignments[(taskIndex + courseIndex + studentIndex) % assignments.length];
          const topic = topics[(taskIndex + studentIndex) % topics.length];
          const date = day(offset + (taskIndex === 4 ? 0 : (courseIndex + studentIndex) % 3 - 1));
          const due = at(date, ['07:30', '12:00', '17:00', '20:00', '23:59'][mix % 5]);
          const finished = state === 'archived' ? mix % 11 !== 0 : state === 'current' && offset < 0 && (courseIndex + taskIndex + studentIndex) % 4 !== 0;
          const finishedAt = finished
            ? new Date(Math.min(Date.parse(due) + (mix % 4 === 0 ? 18 : -12) * 3_600_000, referenceTime - 1)).toISOString()
            : null;
          const stepsDone = finished ? checklist.length : mix % Math.max(1, checklist.length);
          const progress = finished ? 100 : checklist.length ? Math.round(100 * stepsDone / checklist.length) : [0, 0, 25, 75][mix % 4];
          const priority = ['low', 'medium', 'high'][(courseIndex + taskIndex * 2 + studentIndex) % 3];
          const url = mix % 3 === 0 ? `https://example.com/uniplan/${code.toLowerCase()}/${id}` : null;
          insertDeadline.run(id, studentId, termId, subjectId, `${template} · ${topic}`, `Môn ${label}. Tập trung vào ${topic.toLocaleLowerCase('vi-VN')}. ${checklist.length ? 'Đối chiếu bài làm với các bước trong checklist.' : 'Nộp bài theo hướng dẫn trên lớp.'}`, type, due, priority, progress, [0.5, 1, 1.5, 2, 3, 5, 8, 12][mix % 8], reminderOptions[(courseIndex + taskIndex + studentIndex) % 3], url, finishedAt);
          checklist.forEach((step, index) => insertCheck.run(id, index + 1, step, Number(index < stepsDone)));
        });
      });
    });
  });
  const integrity = db.prepare('PRAGMA integrity_check').get();
  if (Object.values(integrity)[0] !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) {
    throw new Error('Dữ liệu không vượt qua kiểm tra toàn vẹn SQLite.');
  }
  db.exec('COMMIT');

  const subjects = db.prepare('SELECT id, name, code, lecturer, location AS room, color, note FROM subjects WHERE semester_id = ? ORDER BY rowid').all(demoSemesterId);
  const statusAtReference = db.prepare(`
    SELECT *, CASE
      WHEN completed_at IS NOT NULL THEN 'completed'
      WHEN julianday(due_at) < julianday(?) THEN 'overdue'
      WHEN progress > 0 THEN 'in_progress'
      ELSE 'pending'
    END AS status FROM deadlines WHERE semester_id = ? ORDER BY due_at, id
  `);
  const steps = db.prepare('SELECT title AS text, done FROM checklist_items WHERE deadline_id = ? ORDER BY position');
  const deadlines = statusAtReference.all(new Date(referenceTime).toISOString(), demoSemesterId).map((row) => ({
    id: -row.id,
    subject: row.subject_id,
    title: row.title,
    type: types[row.type],
    due: localDateTime(row.due_at),
    priority: priorities[row.priority],
    status: statuses[row.status],
    progress: row.progress,
    hours: row.estimated_hours,
    reminder: row.reminder_days,
    description: row.description,
    resourceUrl: row.resource_url,
    completedAt: row.completed_at,
    checklist: steps.all(row.id).map(({ text, done }) => ({ text, done: Boolean(done) })),
  }));
  const semesters = db.prepare(`
    SELECT h.id, h.name, h.state, h.start_date AS start, h.end_date AS end,
      (SELECT COUNT(*) FROM subjects AS s WHERE s.semester_id = h.id) AS subjects,
      (SELECT COUNT(*) FROM deadlines AS d WHERE d.semester_id = h.id) AS deadlines,
      (SELECT COUNT(*) FROM deadlines AS d WHERE d.semester_id = h.id AND d.completed_at IS NOT NULL) AS completed
    FROM semesters AS h
    WHERE h.student_id = 1
    ORDER BY h.state = 'current' DESC, h.start_date DESC
  `).all();
  mkdirSync(outputDir, { recursive: true });
  writeFileSync(databasePath, '', { flag: 'wx' });
  await backup(db, databasePath);
  writeFileSync(snapshotPath, JSON.stringify({ reference, semesters, subjects, deadlines }, null, 2) + '\n', { flag: 'wx' });
  const tables = ['students', 'semesters', 'subjects', 'class_slots', 'deadlines', 'checklist_items', 'calendar_events'];
  console.table(tables.map((table) => ({ table, rows: db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count })));
  console.log(`React demo: ${subjects.length} subjects, ${deadlines.length} deadlines. Reference date: ${reference}.`);
} finally {
  db.close();
}
