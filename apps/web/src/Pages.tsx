import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useApiQuery, useApiMutation } from "./lib/queries";
import { checklistFormSchema, stepFormSchema, serverErrors } from "./lib/forms";
import type { ReactNode } from "react";
import { DEADLINE_BATCH_LIMIT } from '@uniplan/contracts';
import type {
  CalendarItem,
  ChecklistItem,
  Deadline,
  DeadlineDetail,
  DeadlineStatus,
  Profile,
  Semester,
  Statistics,
  Subject,
} from "@uniplan/contracts";
import type {
  AddRecord,
  Changed,
  ChangeStatus,
  CSSVariables,
  DeleteRecord,
  Mutate,
  PageContext,
  RecordId,
} from "./ui-types";
import { Icon } from "./icons";
import { Modal, Picker } from "./Editors";
import { ClassExceptionForm } from './features/calendar/ClassExceptionForm';
import {
  api,
  RequestError,
  errorMessage,
  formatDate,
  formatDateTime,
  labels,
  param,
  percent,
  shiftDate,
  today,
} from "./client";

export function Empty({ children }: { children: ReactNode }) {
  return <p className="app-empty">{children}</p>;
}
export function Waiting({
  resource,
}: {
  resource: { error: string; refetch?: () => unknown };
}) {
  return resource.error ? (
    <div>
      <p className="form-error" role="alert">
        {resource.error}
      </p>
      {resource.refetch && (
        <button className="secondary-btn" onClick={() => resource.refetch?.()}>
          Thử lại
        </button>
      )}
    </div>
  ) : (
    <p className="app-empty" aria-live="polite">
      Đang tải…
    </p>
  );
}
export function Heading({
  title,
  text,
  children,
}: {
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h2>{title}</h2>
        {text && <p>{text}</p>}
      </div>
      <div className="record-actions flex items-center gap-2 flex-wrap">{children}</div>
    </div>
  );
}
export function Meter({ value, color }: { value: number; color?: string }) {
  return (
    <div
      className="app-meter"
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <i style={{ width: `${value}%`, background: color }} />
    </div>
  );
}
function Count({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: number;
  tone: string;
  icon: string;
}) {
  return (
    <div className="stat-card">
      <span className={`stat-icon ${tone}`}>
        <Icon name={icon} />
      </span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}
function DeadlineLine({
  item,
  onOpen,
  score,
}: {
  item: Deadline;
  onOpen: (id: RecordId) => void;
  score?: boolean;
}) {
  return (
    <button className="record-line" onClick={() => onOpen(item.id)}>
      <span className="color-line" style={{ background: item.color }} />
      <span>
        <strong>{item.title}</strong>
        <small>
          {item.subjectName} · {formatDateTime(item.due)}
        </small>
      </span>
      <span className={item.status === "overdue" ? "overdue-text" : ""}>
        {score ? `${item.score} điểm` : labels.status[item.status]}
      </span>
    </button>
  );
}
export function Dashboard({
  term,
  user,
  onOpen,
  onAdd,
  subjects,
  onMutate,
  statistics = false,
}: PageContext & {
  user: Profile;
  onOpen: (id: RecordId) => void;
  onAdd: AddRecord;
  subjects: Subject[];
  onMutate: Mutate;
  statistics?: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const period = params.get("range") === "recent" ? "recent" : "semester";
  const setPeriod = (value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value === "semester") next.delete("range");
      else next.set("range", value);
      return next;
    });
  const now = today();
  const filters =
    period === "recent" ? { from: shiftDate(now, -29), to: now } : {};
  const report = useApiQuery<Statistics>(
    param("/statistics/overview", { semesterId: term?.id, ...filters }),
  );
  const data = report.data;
  const [loadingDemo, setLoadingDemo] = useState(false);
  return (
    <div className="content-page">
      <Heading
        title={statistics ? "Thống kê học tập" : `Chào ${user.name}`}
        text={
          term?.name ?? "Bắt đầu bằng cách tạo học kỳ hoặc nạp dữ liệu mẫu."
        }
      >
        {statistics ? (
          <Picker
            aria-label="Khoảng thống kê"
            className="period-select"
            options={{ semester: "Học kỳ này", recent: "30 ngày gần nhất" }}
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          />
        ) : null}
      </Heading>
      {!statistics && data && (!term || !subjects.length || (period === 'semester' && !data.total)) && (
        <section className="panel data-panel">
          <h3>Bắt đầu lập kế hoạch</h3>
          <div className="record-actions flex flex-wrap items-center gap-2">
            {!term ? <>
              <button className="primary-btn" disabled={loadingDemo} onClick={() => onAdd('semesters')}>Tạo học kỳ</button>
              <button className="secondary-btn" disabled={loadingDemo} onClick={async () => {
                setLoadingDemo(true);
                try { await onMutate('/imports/demo', { method: 'POST' }, 'Đã nạp học kỳ mẫu'); }
                finally { setLoadingDemo(false); }
              }}>{loadingDemo ? 'Đang nạp…' : 'Nạp bộ mẫu'}</button>
            </> : !subjects.length ? (
              <button className="primary-btn" onClick={() => onAdd('subjects')}>Thêm môn đầu tiên</button>
            ) : (
              <button className="primary-btn" onClick={() => onAdd('deadlines')}>Thêm deadline đầu tiên</button>
            )}
          </div>
        </section>
      )}
      {statistics && (
        <p>
          Deadline đã hoàn thành được tính theo ngày hoàn thành; deadline chưa
          hoàn thành được tính theo hạn nộp.
        </p>
      )}
      {data && report.error && <Waiting resource={report} />}
      {!data ? (
        <Waiting resource={report} />
      ) : (
        <>
          <section className="stats-grid">
            <Count
              label="Deadline hôm nay"
              value={data.dueToday}
              tone="indigo"
              icon="calendar"
            />
            <Count
              label="Trong 7 ngày tới"
              value={data.dueInSevenDays}
              tone="amber"
              icon="clock"
            />
            <Count
              label="Đã hoàn thành"
              value={data.counts.completed}
              tone="green"
              icon="check"
            />
            <Count
              label="Quá hạn"
              value={data.counts.overdue}
              tone="rose"
              icon="flag"
            />
          </section>
          <div className="dashboard-columns">
            {!statistics && (
              <section className="panel data-panel">
                <h3>Bạn nên làm gì tiếp theo?</h3>
                {data.recommendations.length ? (
                  data.recommendations.map((item) => (
                    <DeadlineLine
                      key={item.id}
                      item={item}
                      onOpen={onOpen}
                      score
                    />
                  ))
                ) : (
                  <Empty>Chưa có deadline cần xử lý.</Empty>
                )}
              </section>
            )}
            <section className="panel data-panel">
              <h3>Tiến độ {statistics ? "trong khoảng đã chọn" : "học kỳ"}</h3>
              <div className="completion-number">
                {percent(data.counts.completed, data.total)}%
              </div>
              <Meter value={percent(data.counts.completed, data.total)} />
              <p>
                {data.counts.completed}/{data.total} deadline hoàn thành ·{" "}
                {data.onTime} đúng hạn · {data.late} trễ hạn
              </p>
              {statistics && (
                <div className="status-summary">
                  {Object.entries(data.counts).map(([key, count]) => (
                    <span key={key}>
                      {labels.status[key as DeadlineStatus]}{" "}
                      <strong>{count}</strong>
                    </span>
                  ))}
                </div>
              )}
            </section>
            {!statistics && (
              <section className="panel data-panel">
                <h3>Deadline sắp tới</h3>
                {data.upcoming.length ? (
                  data.upcoming.map((item) => (
                    <DeadlineLine key={item.id} item={item} onOpen={onOpen} />
                  ))
                ) : (
                  <Empty>Không có deadline sắp tới.</Empty>
                )}
              </section>
            )}
            <section className="panel data-panel">
              <h3>Deadline theo môn</h3>
              {data.subjects.length ? (
                data.subjects.map((course) => (
                  <div className="report-row" key={course.id}>
                    <span>{course.name}</span>
                    <Meter
                      value={percent(course.completed, course.total)}
                      color={course.color}
                    />
                    <strong>
                      {course.completed}/{course.total}
                    </strong>
                  </div>
                ))
              ) : (
                <Empty>Chưa có số liệu theo môn.</Empty>
              )}
            </section>
            {statistics && (
              <>
                <section className="panel data-panel">
                  <h3>Tỷ lệ hoàn thành theo tuần</h3>
                  {data.weeks.map((week) => (
                    <div className="report-row" key={week.start}>
                      <span>
                        {formatDate(week.start).slice(0, 5)} –{" "}
                        {formatDate(week.end).slice(0, 5)}
                      </span>
                      <Meter value={percent(week.completed, week.total)} />
                      <strong>
                        {week.completed}/{week.total}
                      </strong>
                    </div>
                  ))}
                </section>
                <section className="panel data-panel">
                  <h3>{data.streak} ngày hoàn thành liên tiếp</h3>
                  <div
                    className="heatmap"
                    aria-label="Hoạt động trong 35 ngày gần nhất"
                  >
                    {data.activity.map(({ day, count }) => (
                      <i
                        key={day}
                        className={
                          count > 1 ? "hot" : count === 1 ? "warm" : ""
                        }
                        title={`${formatDate(day)}: ${count} deadline`}
                      />
                    ))}
                  </div>
                </section>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const initialFilters = {
  search: "",
  subjectId: "",
  type: "",
  status: "",
  priority: "",
  from: "",
  to: "",
  period: "",
  sort: "due",
};
const batchLabels = {
  complete: 'Đánh dấu hoàn thành',
  reopen: 'Mở lại về 0%',
  high: 'Ưu tiên cao',
  medium: 'Ưu tiên trung bình',
  low: 'Ưu tiên thấp',
} as Record<string, string>;

export function DeadlinePage({
  term,
  subjects,
  onAdd,
  onOpen,
  onStatus,
}: PageContext & {
  subjects: Subject[];
  onAdd: AddRecord;
  onOpen: (id: RecordId) => void;
  onStatus: ChangeStatus;
}) {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(
    Object.entries(initialFilters).map(([key, value]) => [
      key,
      params.get(key) ?? value,
    ]),
  ) as typeof initialFilters;
  const [search, setSearch] = useState(filters.search);
  useEffect(() => {
    setSearch(filters.search);
  }, [filters.search]);
  useEffect(() => {
    if (search === filters.search) return;
    const timer = window.setTimeout(
      () =>
        setParams(
          (current) => {
            const next = new URLSearchParams(current);
            if (search) next.set("search", search);
            else next.delete("search");
            return next;
          },
          { replace: true },
        ),
      250,
    );
    return () => window.clearTimeout(timer);
  }, [search, filters.search, setParams]);
  const query = { ...filters, semesterId: term?.id };
  if (!subjects.some((course) => course.id === query.subjectId))
    query.subjectId = "";
  const result = useApiQuery<Deadline[]>(param("/deadlines", query));
  const batch = useApiMutation<{ updated: number; skipped: number }>();
  const [choosing, setChoosing] = useState(false);
  const [checked, setChecked] = useState<Map<number, number>>(() => new Map());
  const [operation, setOperation] = useState('complete');
  const [batchNotice, setBatchNotice] = useState<{ text: string; error?: boolean }>();
  const batchScope = JSON.stringify(query);
  useEffect(() => {
    setChecked(new Map());
    setBatchNotice(undefined);
  }, [batchScope]);
  const rows = result.data ?? [];
  const selected = rows.flatMap(item => {
    const version = checked.get(item.id);
    return version === undefined ? [] : [{ id: item.id, version }];
  });
  async function applyBatch() {
    if (!selected.length) return;
    if (!window.confirm(`Áp dụng “${batchLabels[operation]}” cho ${selected.length} deadline đã chọn?`)) return;
    const change = operation === 'complete' || operation === 'reopen'
      ? { action: operation }
      : { action: 'priority', priority: operation };
    setBatchNotice(undefined);
    try {
      const { updated, skipped } = await batch.mutateAsync({
        path: '/deadlines/batch', options: { method: 'PATCH', data: { records: selected, change } },
      });
      setChecked(new Map());
      setBatchNotice({ text: `Đã cập nhật ${updated} deadline${skipped ? `, ${skipped} mục đã có trạng thái hoặc mức ưu tiên được chọn` : ''}.` });
    } catch (error) {
      if (error instanceof RequestError && error.code === 'RECORD_CONFLICT') setChecked(new Map());
      setBatchNotice({ text: errorMessage(error), error: true });
    }
  }
  const patch = (key: keyof typeof initialFilters, value: string) => {
    if (key === "search") {
      setSearch(value);
      return;
    }
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set(key, value);
      else next.delete(key);
      if (["from", "to"].includes(key)) next.delete("period");
      return next;
    });
  };
  const quick = (value: Partial<typeof initialFilters>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const key of Object.keys(initialFilters)) next.delete(key);
      for (const [key, entry] of Object.entries(value)) next.set(key, entry);
      return next;
    });
  return (
    <div className="content-page">
      <Heading title="Deadline" text={term?.name}>
        <button className="primary-btn" onClick={() => onAdd("deadlines")}>
          Thêm deadline
        </button>
      </Heading>
      <div className="quick-filters">
        <button onClick={() => quick({ period: "today" })}>Hôm nay</button>
        <button onClick={() => quick({ period: "next7", status: "open" })}>
          7 ngày tới
        </button>
        <button onClick={() => quick({ status: "open" })}>
          Chưa hoàn thành
        </button>
        <button onClick={() => quick({ status: "overdue" })}>Quá hạn</button>
        <button onClick={() => quick({ priority: "high" })}>Ưu tiên cao</button>
      </div>
      <div className="panel filter-controls">
        <label>
          Tìm kiếm
          <input
            value={search}
            onChange={(event) => patch("search", event.target.value)}
            placeholder="Tiêu đề, tên hoặc mã môn"
          />
        </label>
        <label>
          Môn học
          <Picker
            value={query.subjectId}
            onChange={(e) => patch("subjectId", e.target.value)}
            options={{
              "": "Tất cả môn",
              ...Object.fromEntries(subjects.map((s) => [s.id, s.name])),
            }}
          />
        </label>
        <label>
          Loại
          <Picker
            value={filters.type}
            onChange={(e) => patch("type", e.target.value)}
            options={{ "": "Tất cả", ...labels.type }}
          />
        </label>
        <label>
          Trạng thái
          <Picker
            value={filters.status}
            onChange={(e) => patch("status", e.target.value)}
            options={{
              "": "Tất cả",
              open: "Chưa hoàn thành",
              ...labels.status,
            }}
          />
        </label>
        <label>
          Ưu tiên
          <Picker
            value={filters.priority}
            onChange={(e) => patch("priority", e.target.value)}
            options={{ "": "Tất cả", ...labels.priority }}
          />
        </label>
        <label>
          Từ ngày
          <input
            type="date"
            value={filters.from}
            onChange={(e) => patch("from", e.target.value)}
          />
        </label>
        <label>
          Đến ngày
          <input
            type="date"
            value={filters.to}
            onChange={(e) => patch("to", e.target.value)}
          />
        </label>
        <label>
          Sắp xếp
          <Picker
            value={filters.sort}
            onChange={(e) => patch("sort", e.target.value)}
            options={{
              due: "Hạn gần nhất",
              priority: "Ưu tiên",
              progress: "Tiến độ",
              smart: "Điểm khẩn cấp",
            }}
          />
        </label>
        <button className="secondary-btn" onClick={() => quick({})}>
          Xóa bộ lọc
        </button>
      </div>
      {result.data && result.error && <Waiting resource={result} />}
      {result.data ? (
        <div className="panel data-panel">
          <h3>{result.data.length} deadline</h3>
          {!!rows.length && <button type="button" className="secondary-btn" disabled={batch.isPending} onClick={() => {
            setChoosing(!choosing);
            setChecked(new Map());
          }}>{choosing ? 'Thoát chế độ chọn' : 'Chọn nhiều deadline'}</button>}
          {choosing && !!rows.length && <div className="record-actions flex items-center gap-2 flex-wrap">
            <span>Đã chọn {selected.length}/{DEADLINE_BATCH_LIMIT}</span>
            <button type="button" className="secondary-btn" disabled={batch.isPending} onClick={() => setChecked(
              new Map(rows.slice(0, DEADLINE_BATCH_LIMIT).map(item => [item.id, item.version])),
            )}>{rows.length > DEADLINE_BATCH_LIMIT ? 'Chọn 50 mục đầu' : 'Chọn tất cả mục hiển thị'}</button>
            <button type="button" className="secondary-btn" disabled={batch.isPending || !selected.length} onClick={() => setChecked(new Map())}>Bỏ chọn</button>
            <Picker aria-label="Thao tác hàng loạt" options={batchLabels} value={operation} disabled={batch.isPending} onChange={event => setOperation(event.target.value)} />
            <button type="button" className="primary-btn" disabled={batch.isPending || !selected.length} onClick={applyBatch}>Áp dụng</button>
          </div>}
          {batchNotice && <p role={batchNotice.error ? 'alert' : 'status'}>{batchNotice.text}</p>}
          {!result.data.length && <Empty>Không có deadline phù hợp.</Empty>}
          {result.data.map((item) => (
            <div className="deadline-record" key={item.id}>
              {choosing ? <input type="checkbox" aria-label={'Chọn ' + item.title}
                checked={checked.has(item.id)}
                disabled={batch.isPending || (!checked.has(item.id) && selected.length >= DEADLINE_BATCH_LIMIT)}
                onChange={event => {
                  const next = new Map(checked);
                  if (event.target.checked) next.set(item.id, item.version);
                  else next.delete(item.id);
                  setChecked(next);
                }} /> :
              <button
                className={`round-check ${item.status === "completed" ? "done" : ""}`}
                aria-label={
                  item.status === "completed"
                    ? "Mở lại " + item.title
                    : "Hoàn thành " + item.title
                }
                onClick={() =>
                  onStatus(
                    item.id,
                    item.status === "completed" ? "in_progress" : "completed",
                    item.version,
                  )
                }
              >
                <Icon name="check" size={15} />
              </button>}
              <DeadlineLine item={item} onOpen={onOpen} />
              <span className="deadline-progress-label">
                {labels.priority[item.priority]} · {item.progress}%
              </span>
            </div>
          ))}
        </div>
      ) : (
        <Waiting resource={result} />
      )}
    </div>
  );
}

export function SubjectPage({
  subjects,
  term,
  onAdd,
  onDelete,
}: {
  subjects: Subject[];
  term?: Semester;
  onAdd: AddRecord;
  onDelete: DeleteRecord;
}) {
  const [search, setSearch] = useState("");
  const match = subjects.filter((course) =>
    `${course.name} ${course.code}`
      .toLocaleLowerCase("vi-VN")
      .includes(search.trim().toLocaleLowerCase("vi-VN")),
  );
  return (
    <div className="content-page">
      <Heading title="Môn học" text={term?.name}>
        <button className="primary-btn" onClick={() => onAdd("subjects")}>
          Thêm môn học
        </button>
      </Heading>
      <label className="search-field course-search">
        <Icon name="search" size={16} />
        <input
          aria-label="Tìm môn học"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên hoặc mã môn"
        />
      </label>
      <div className="subject-grid">
        {match.map((course) => (
          <section
            className="subject-card panel data-panel"
            key={course.id}
            style={{ "--subject": course.color } as CSSVariables}
          >
            <span className="subject-code">{course.code}</span>
            <h3>{course.name}</h3>
            {course.lecturer && <p>{course.lecturer}</p>}
            {course.location && <p>{course.location}</p>}
            {course.note && <p>{course.note}</p>}
            <ul className="slot-list">
              {course.slots.map((slot) => (
                <li key={`${slot.weekday}-${slot.start}`}>
                  {slot.weekday === 7 ? "Chủ Nhật" : `Thứ ${slot.weekday + 1}`}{" "}
                  · {slot.start} – {slot.end} · {labels.delivery[slot.delivery]}{" "}
                  {slot.location && `· ${slot.location}`}
                </li>
              ))}
            </ul>
            <div className="record-actions flex items-center gap-2 flex-wrap">
              <button
                className="secondary-btn"
                onClick={() => onAdd("subjects", course)}
              >
                Chỉnh sửa
              </button>
              <button
                className="secondary-btn destructive"
                onClick={() =>
                  onDelete(
                    "subjects",
                    course,
                    "Xóa môn học và các deadline, buổi học, sự kiện gắn với môn này?",
                  )
                }
              >
                Xóa
              </button>
            </div>
          </section>
        ))}
      </div>
      {!match.length && <Empty>Chưa có môn học phù hợp.</Empty>}
    </div>
  );
}

export function SemesterPage({
  terms,
  onAdd,
  onDelete,
  onActivate,
  onPick,
}: {
  terms: Semester[];
  onAdd: AddRecord;
  onDelete: DeleteRecord;
  onActivate: (id: number, version: number) => Promise<void>;
  onPick: (id: number) => void;
}) {
  return (
    <div className="content-page">
      <Heading title="Học kỳ">
        <button className="primary-btn" onClick={() => onAdd("semesters")}>
          Tạo học kỳ
        </button>
      </Heading>
      <div className="semester-list">
        {terms.map((term) => (
          <section
            className={`semester-card panel ${term.state}`}
            key={term.id}
          >
            <div className="semester-banner">
              <span>{labels.state[term.state]}</span>
              <strong>{term.name}</strong>
              <p>
                {formatDate(term.start)} – {formatDate(term.end)}
              </p>
            </div>
            <div className="semester-details">
              <div>
                <span>Môn học</span>
                <strong>{term.subjectCount}</strong>
              </div>
              <div>
                <span>Hoàn thành</span>
                <strong>
                  {term.completedCount}/{term.deadlineCount} deadline
                </strong>
              </div>
              <div className="record-actions flex items-center gap-2 flex-wrap">
                <button
                  className="secondary-btn"
                  onClick={() => onPick(term.id)}
                >
                  Mở học kỳ
                </button>
                {term.state !== "current" && (
                  <button
                    className="secondary-btn"
                    onClick={() => onActivate(term.id, term.version)}
                  >
                    Đặt hiện tại
                  </button>
                )}
                <button
                  className="secondary-btn"
                  onClick={() => onAdd("semesters", term)}
                >
                  Chỉnh sửa
                </button>
                <button
                  className="secondary-btn destructive"
                  onClick={() =>
                    onDelete(
                      "semesters",
                      term,
                      "Xóa học kỳ này cùng toàn bộ môn học, deadline và sự kiện trong kỳ?",
                    )
                  }
                >
                  Xóa
                </button>
              </div>
            </div>
          </section>
        ))}
      </div>
      {!terms.length && (
        <Empty>
          Chưa có học kỳ. Tạo học kỳ hoặc nạp mẫu trong Hồ sơ & cài đặt.
        </Empty>
      )}
    </div>
  );
}

const dayOfWeek = (day: string) =>
  (new Date(day + "T00:00Z").getUTCDay() + 6) % 7;
const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export function CalendarPage({
  term,
  onOpen,
  onAdd,
  onDelete,
}: PageContext & {
  onOpen: (id: RecordId) => void;
  onAdd: AddRecord;
  onDelete: DeleteRecord;
}) {
  const [params, setParams] = useSearchParams();
  const view = ["week", "list"].includes(params.get("view") ?? "")
    ? params.get("view")!
    : "month";
  const candidate = params.get("date") ?? "";
  const parsed = new Date(candidate + "T00:00:00Z");
  const cursor =
    /^\d{4}-\d{2}-\d{2}$/.test(candidate) &&
    Number.isFinite(+parsed) &&
    parsed.toISOString().slice(0, 10) === candidate
      ? candidate
      : today();
  const setCalendar = (values: Record<string, string>) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(values)) next.set(key, value);
      return next;
    });
  const setView = (view: string) => setCalendar({ view });
  const setCursor = (date: string) => setCalendar({ date });
  const [selected, setSelected] = useState<Exclude<
    CalendarItem,
    { category: "deadline" }
  > | null>(null);
  const month = cursor.slice(0, 7);
  const first =
    view === "month" ? month + "-01" : view === "week" ? cursor : month + "-01";
  const from = view === "list" ? first : shiftDate(first, -dayOfWeek(first));
  const size = view === "week" ? 7 : 42;
  const to =
    view === "list"
      ? shiftDate(shiftDate(first, 32).slice(0, 7) + "-01", -1)
      : shiftDate(from, size - 1);
  const result = useApiQuery<CalendarItem[]>(
    param("/calendar", { semesterId: term?.id, from, to }),
  );
  const changePeriod = (direction: number) => {
    if (view === "week") {
      setCursor(shiftDate(cursor, 7 * direction));
      return;
    }
    const date = new Date(month + "-01T00:00Z");
    date.setUTCMonth(date.getUTCMonth() + direction);
    setCursor(date.toISOString().slice(0, 10));
  };
  const open = (item: CalendarItem) =>
    item.category === "deadline" ? onOpen(item.id) : setSelected(item);
  const intersects = (item: CalendarItem, day: string) =>
    item.start < shiftDate(day, 1) &&
    (item.end ? item.end > day + "T00:00" : item.start.slice(0, 10) === day);
  const items = result.data ?? [];
  return (
    <div className="content-page study-calendar">
      <Heading
        title="Lịch học tập"
        text="Lịch học, deadline và sự kiện theo giờ Việt Nam."
      >
        <button className="secondary-btn" onClick={() => window.print()}>
          In lịch
        </button>
        <button
          className="primary-btn"
          onClick={() => onAdd("events", null, cursor)}
        >
          Thêm sự kiện
        </button>
      </Heading>
      <div className="calendar-controls">
        <div className="record-actions flex items-center gap-2 flex-wrap">
          <button
            className="secondary-btn"
            onClick={() => changePeriod(-1)}
            aria-label="Kỳ trước"
          >
            ‹
          </button>
          <strong>
            {view === "week"
              ? `${formatDate(from)} – ${formatDate(to)}`
              : `Tháng ${month.slice(5)} / ${month.slice(0, 4)}`}
          </strong>
          <button
            className="secondary-btn"
            onClick={() => changePeriod(1)}
            aria-label="Kỳ sau"
          >
            ›
          </button>
          <button className="secondary-btn" onClick={() => setCursor(today())}>
            Hôm nay
          </button>
        </div>
        <div className="segmented">
          {Object.entries({
            month: "Tháng",
            week: "Tuần",
            list: "Danh sách",
          }).map(([key, title]) => (
            <button
              key={key}
              className={view === key ? "active" : ""}
              onClick={() => setView(key)}
            >
              {title}
            </button>
          ))}
        </div>
      </div>
      {result.data && result.error && <Waiting resource={result} />}
      {!result.data ? (
        <Waiting resource={result} />
      ) : view === "list" ? (
        <div className="panel data-panel agenda-list">
          {items.map((item) => (
            <button key={item.category + item.id} onClick={() => open(item)}>
              <time>{formatDateTime(item.start)}</time>
              <i style={{ background: item.color }} />
              <div>
                <strong>{item.title}</strong>
                <span>{categoryLabel(item)}</span>
              </div>
            </button>
          ))}
          {!items.length && <Empty>Không có lịch trong khoảng này.</Empty>}
        </div>
      ) : (
        <div className="calendar-panel panel">
          <div className="weekdays">
            {weekdays.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>
          <div className="month-grid">
            {Array.from({ length: size }, (_, index) => {
              const day = shiftDate(from, index);
              const events = items.filter((item) => intersects(item, day));
              return (
                <div
                  key={day}
                  className={`calendar-day ${day === today() ? "today" : ""} ${day.slice(0, 7) !== month && view === "month" ? "muted" : ""}`}
                >
                  <b>{Number(day.slice(8))}</b>
                  {(view === "month" ? events.slice(0, 3) : events).map(
                    (item) => (
                      <button
                        key={item.category + item.id}
                        style={{ "--event": item.color } as CSSVariables}
                        title={`${categoryLabel(item)} · ${item.title}`}
                        onClick={() => open(item)}
                      >
                        {item.start.slice(11, 16)} {item.title}
                        {item.category === 'class' && item.exception && ` · ${categoryLabel(item)}`}
                      </button>
                    ),
                  )}
                  {view === "month" && events.length > 3 && (
                    <button
                      style={{ "--event": "var(--primary)" } as CSSVariables}
                      onClick={() => {
                        setCalendar({ date: day, view: "week" });
                      }}
                    >
                      +{events.length - 3} mục
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {selected && (
        <Modal title={selected.title} onClose={() => setSelected(null)}>
          <p>
            {categoryLabel(selected)} · {formatDateTime(selected.start)}
          </p>
          <p>Kết thúc {formatDateTime(selected.end)}</p>
          {selected.location && <p>{selected.location}</p>}
          {selected.category === 'class' && <>
            <ClassExceptionForm item={selected} onSaved={() => setSelected(null)} />
            <p>Để đổi lịch tất cả các tuần, vào Môn học → Chỉnh sửa môn.</p>
          </>}
          {selected.category === "event" && (
            <div className="record-actions flex items-center gap-2 flex-wrap">
              <button
                className="secondary-btn"
                onClick={() => {
                  setSelected(null);
                  onAdd("events", selected);
                }}
              >
                Chỉnh sửa
              </button>
              <button
                className="secondary-btn destructive"
                onClick={async () => {
                  if (await onDelete("events", selected, "Xóa sự kiện này?"))
                    setSelected(null);
                }}
              >
                Xóa
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}

function categoryLabel(item: CalendarItem) {
  if (item.category === "deadline") return labels.type[item.type];
  if (item.category === 'class') {
    if (item.exception?.action === 'cancel') return 'Nghỉ học';
    if (item.exception?.action === 'makeup') return 'Học bù';
    if (item.exception?.action === 'move') return 'Đổi lịch';
  }
  return item.category === "class"
    ? "Lịch học · " + labels.delivery[item.delivery]
    : labels.kind[item.kind];
}

interface DetailActions {
  onAdd: AddRecord;
  onDelete: DeleteRecord;
  onStatus: ChangeStatus;
  onChanged: Changed;
}
export function DeadlineDetails({
  id,
  onClose,
  onAdd,
  onDelete,
  onStatus,
  onChanged,
}: DetailActions & {
  id: RecordId;
  onClose: () => void;
}) {
  const result = useApiQuery<DeadlineDetail>("/deadlines/" + id);
  return (
    <Modal title={result.data?.title ?? "Chi tiết deadline"} onClose={onClose}>
      {result.data ? (
        <DeadlineBody
          key={String(id)}
          item={result.data}
          onAdd={onAdd}
          onDelete={onDelete}
          onStatus={onStatus}
          onChanged={onChanged}
          onReload={async () => {
            const fresh = await result.refetch();
            if (fresh.error || !fresh.data) throw fresh.error ?? new Error('Không tải được bản mới.');
            return fresh.data;
          }}
        />
      ) : (
        <Waiting resource={result} />
      )}
    </Modal>
  );
}
function DeadlineBody({
  item,
  onAdd,
  onDelete,
  onChanged,
  onReload,
}: DetailActions & { item: DeadlineDetail; onReload: () => Promise<DeadlineDetail> }) {
  const draftVersion = useRef(item.version);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const {
    control,
    register,
    handleSubmit,
    reset,
    getValues,
    setError,
    clearErrors,
    formState: { isDirty, isSubmitting, errors },
  } = useForm<{ checklist: ChecklistItem[] }>({
    resolver: zodResolver(checklistFormSchema),
    defaultValues: { checklist: item.checklist },
  });
  const {
    fields: steps,
    append,
    remove,
  } = useFieldArray({ control, name: "checklist" });
  const draft = useForm<{ text: string }>({
    resolver: zodResolver(stepFormSchema),
    defaultValues: { text: "" },
  });
  const mutation = useApiMutation<DeadlineDetail>();
  const busy = isSubmitting || mutation.isPending || reloading;
  useEffect(() => {
    if (!isDirty && !busy) draftVersion.current = item.version;
    if (
      !isDirty &&
      !busy &&
      JSON.stringify(getValues("checklist")) !== JSON.stringify(item.checklist)
    )
      reset({ checklist: item.checklist });
  }, [item.checklist, item.version, isDirty, busy, getValues, reset]);
  const mutate = async (
    action: "checklist" | "duplicate" | "status",
    data: unknown,
    message: string,
  ) => {
    clearErrors("root");
    try {
      const result = await mutation.mutateAsync({
        path: `/deadlines/${item.id}/${action}`,
        options: {
          method:
            action === "checklist"
              ? "PUT"
              : action === "status"
                ? "PATCH"
                : "POST",
          data,
          version: action === 'duplicate' ? undefined : action === 'checklist' ? draftVersion.current : item.version,
        },
      });
      if (action !== "duplicate") { draftVersion.current = result.version; reset({ checklist: result.checklist }); }
      setConflict(false);
      onChanged(message);
    } catch (error) {
      setConflict(error instanceof RequestError && error.code === 'RECORD_CONFLICT');
      serverErrors(error, setError);
    }
  };
  return (
    <div className="deadline-details">
      <p>
        {item.subjectName} · {labels.type[item.type]} ·{" "}
        {labels.status[item.status]}
      </p>
      <p>
        Hạn nộp {formatDateTime(item.due)} · Ưu tiên{" "}
        {labels.priority[item.priority]} · {item.estimatedHours} giờ dự kiến
      </p>
      {item.description && <p className="preserve-lines whitespace-pre-wrap">{item.description}</p>}
      {item.resourceUrl && (
        <p>
          <a href={item.resourceUrl} target="_blank" rel="noreferrer">
            Mở tài liệu
          </a>
        </p>
      )}
      <div className="record-actions flex items-center gap-2 flex-wrap">
        <strong>Tiến độ {item.progress}%</strong>
        <Meter value={item.progress} color={item.color} />
      </div>
      <fieldset className="schedule-fields">
        <legend>Checklist</legend>
        {steps.map((step, index) => (
          <div className="checklist-row" key={step.id}>
            <label>
              <input
                type="checkbox"
                {...register(`checklist.${index}.done`)}
                disabled={busy}
              />{" "}
              {step.text}
            </label>
            <button
              className="icon-btn"
              disabled={busy}
              aria-label={`Bỏ bước ${step.text}`}
              onClick={() => remove(index)}
            >
              <Icon name="x" size={16} />
            </button>
          </div>
        ))}
        <form
          className="inline-form"
          noValidate
          onSubmit={draft.handleSubmit((value) => {
            if (steps.length < 50) {
              append({ text: value.text, done: false });
              draft.reset();
            }
          })}
        >
          <input
            {...draft.register("text")}
            maxLength={180}
            placeholder="Bước tiếp theo"
            aria-label="Bước mới trong checklist"
            aria-invalid={Boolean(draft.formState.errors.text)}
            disabled={busy}
          />
          <button
            className="secondary-btn"
            disabled={busy || steps.length >= 50 || !draft.watch("text").trim()}
          >
            Thêm bước
          </button>
        </form>
        {draft.formState.errors.text?.message && (
          <p className="field-error" role="alert">
            {draft.formState.errors.text.message}
          </p>
        )}
        <button
          className="secondary-btn"
          disabled={busy || !isDirty}
          onClick={handleSubmit((value) =>
            mutate("checklist", value, "Đã lưu checklist"),
          )}
        >
          Lưu checklist
        </button>
      </fieldset>
      {errors.root?.server?.message && (
        <p className="form-error" role="alert">
          {errors.root.server.message}
        </p>
      )}
      {conflict && <button className="secondary-btn" disabled={busy} onClick={async () => {
        if (!window.confirm('Tải bản mới sẽ thay bản nháp checklist. Tiếp tục?')) return;
        setReloading(true);
        try { const latest = await onReload(); draftVersion.current = latest.version; reset({ checklist: latest.checklist }); setConflict(false); }
        catch (error) { serverErrors(error, setError); }
        finally { setReloading(false); }
      }}>Tải bản mới</button>}
      <div className="record-actions flex items-center gap-2 flex-wrap">
        <button
          className="primary-btn"
          disabled={busy}
          onClick={() => {
            if (
              isDirty &&
              !window.confirm(
                "Checklist có thay đổi chưa lưu. Bỏ các thay đổi để đổi trạng thái deadline?",
              )
            )
              return;
            void mutate(
              "status",
              {
                status:
                  item.status === "completed" ? "in_progress" : "completed",
              },
              item.status === "completed"
                ? "Đã mở lại deadline"
                : "Đã hoàn thành deadline",
            );
          }}
        >
          {item.status === "completed" ? "Mở lại" : "Đánh dấu hoàn thành"}
        </button>
        <button
          className="secondary-btn"
          disabled={busy}
          onClick={() => onAdd("deadlines", item)}
        >
          Chỉnh sửa
        </button>
        <button
          className="secondary-btn"
          disabled={busy}
          onClick={() => mutate("duplicate", undefined, "Đã tạo bản sao")}
        >
          Nhân bản
        </button>
        <button
          className="secondary-btn destructive"
          disabled={busy}
          onClick={() =>
            onDelete("deadlines", item, "Xóa deadline này và checklist?")
          }
        >
          Xóa
        </button>
      </div>
    </div>
  );
}
