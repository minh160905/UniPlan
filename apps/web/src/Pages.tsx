import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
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
import { confirmDialog } from "./ui/ConfirmDialog";
import { RollingNumber } from "./ui/RollingNumber";
import { Reveal, Skeleton, useWaited } from "./ui/Skeleton";
import type { SkeletonShape } from "./ui/Skeleton";
import { confetti, popDots } from "./ui/celebrate";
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
  shape,
}: {
  resource: { error: string; refetch?: () => unknown };
  shape?: SkeletonShape;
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
    <Skeleton shape={shape} />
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
const weekdayNames = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];
const shortWeekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + "T00:00Z") - Date.parse(from + "T00:00Z")) / 86_400_000);
const weekdayOf = (day: string) => (new Date(day + "T00:00Z").getUTCDay() + 6) % 7;

function dueNote(item: Deadline, now: string) {
  const diff = daysBetween(now, item.due.slice(0, 10));
  const time = item.due.slice(11, 16);
  if (item.status === "overdue")
    return diff === 0 ? `quá hạn lúc ${time} hôm nay` : `trễ ${-diff} ngày`;
  if (diff === 0) return `hạn ${time} hôm nay`;
  if (diff === 1) return `hạn ${time} ngày mai`;
  return `còn ${diff} ngày`;
}

export function DeadlineLine({
  item,
  onOpen,
  note,
}: {
  item: Deadline;
  onOpen: (id: RecordId) => void;
  note?: string;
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
      <span className={`status-pill ${item.status}`}>
        {note ?? labels.status[item.status]}
      </span>
    </button>
  );
}

function StatStrip({ data }: { data: Statistics }) {
  const cells = [
    ["Hạn nộp hôm nay", data.dueToday, ""],
    ["Trong 7 ngày tới", data.dueInSevenDays, ""],
    ["Đã hoàn thành", data.counts.completed, "good"],
    ["Quá hạn", data.counts.overdue, "bad"],
  ] as const;
  return (
    <section className="stat-strip" aria-label="Tóm tắt deadline">
      {cells.map(([label, value, tone]) => (
        <div key={label}>
          <strong className={tone}><RollingNumber value={value} /></strong>
          <span>{label}</span>
        </div>
      ))}
    </section>
  );
}

function SubjectProgress({ data, title }: { data: Statistics; title: string }) {
  return (
    <section className="panel data-panel">
      <h3>{title}</h3>
      {data.subjects.length ? (
        <div className="subject-progress">
          {data.subjects.map((course) => (
            <div className="report-row" key={course.id}>
              <span>{course.name}</span>
              <Meter value={percent(course.completed, course.total)} color={course.color} />
              <strong>
                {course.completed}/{course.total}
              </strong>
            </div>
          ))}
        </div>
      ) : (
        <Empty>Chưa có số liệu theo môn.</Empty>
      )}
    </section>
  );
}

function TodayAgenda({
  items,
  day,
  onOpen,
}: {
  items: CalendarItem[];
  day: string;
  onOpen: (id: RecordId) => void;
}) {
  const todays = items
    .filter((item) => item.start.slice(0, 10) === day)
    .sort((a, b) => a.start.localeCompare(b.start));
  const times = [...new Set(todays.map((item) => item.start.slice(11, 16)))];
  return (
    <section className="panel data-panel today-panel">
      <div className="panel-head">
        <h3>Hôm nay, {formatDate(day).slice(0, 5)}</h3>
        <Link to="/calendar?view=week">Mở lịch tuần</Link>
      </div>
      {!todays.length && (
        <div className="agenda-empty">
          <strong>Hôm nay trống lịch</strong>
          <p>
            Không có buổi học, sự kiện
            <br />
            hay hạn nộp nào trong ngày.
          </p>
          <Link to="/calendar?view=week">Xem cả tuần</Link>
        </div>
      )}
      <div className="agenda-day" hidden={!todays.length}>
        {times.map((time) => {
          const slot = todays.filter((item) => item.start.slice(11, 16) === time);
          const blocks = slot.filter(
            (item): item is Exclude<CalendarItem, { category: "deadline" }> =>
              item.category !== "deadline",
          );
          const tasks = slot.filter(
            (item): item is Extract<CalendarItem, { category: "deadline" }> =>
              item.category === "deadline",
          );
          return (
            <div className="agenda-slot" key={time}>
              <time>{time}</time>
              <div>
                {blocks.map((item) => (
                  <Link
                    key={item.category + item.id}
                    className="agenda-block"
                    to={`/calendar?view=week&date=${day}`}
                    style={{ "--event": item.color } as CSSVariables}
                  >
                    <strong>{item.title}</strong>
                    <span>
                      {item.start.slice(11, 16)}
                      {item.end ? ` – ${item.end.slice(11, 16)}` : ""}
                      {item.location ? ` · ${item.location}` : ""}
                    </span>
                    <em>{categoryLabel(item)}</em>
                  </Link>
                ))}
                {tasks.slice(0, 2).map((item) => (
                  <button
                    key={item.id}
                    className={`agenda-task ${item.status}`}
                    onClick={() => onOpen(item.id)}
                  >
                    <i style={{ background: item.color }} />
                    <strong>{item.title}</strong>
                    <span>
                      {item.status === "overdue" || item.status === "completed"
                        ? labels.status[item.status]
                        : `${labels.status[item.status]} ${item.progress}%`}
                    </span>
                  </button>
                ))}
                {tasks.length > 2 && (
                  <Link className="agenda-more" to="/deadlines?period=today">
                    và {tasks.length - 2} hạn nộp khác lúc {time}
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function WeekAhead({ items, day }: { items: CalendarItem[]; day: string }) {
  const days = Array.from({ length: 7 }, (_, index) => shiftDate(day, index + 1));
  const counts = days.map(
    (date) =>
      items.filter(
        (item) =>
          item.category === "deadline" &&
          item.status !== "completed" &&
          item.start.slice(0, 10) === date,
      ).length,
  );
  const top = Math.max(1, ...counts);
  const total = counts.reduce((sum, value) => sum + value, 0);
  return (
    <section className="panel data-panel">
      <div className="panel-head">
        <h3>7 ngày tới</h3>
        <span>{total} hạn nộp chưa xong</span>
      </div>
      <div className="week-ahead">
        {days.map((date, index) => (
          <Link
            key={date}
            to={`/calendar?view=week&date=${date}`}
            aria-label={`${weekdayNames[weekdayOf(date)]} ${formatDate(date)}: ${counts[index]} hạn nộp`}
            title={`${formatDate(date)}: ${counts[index]} hạn nộp`}
          >
            <b>{counts[index]}</b>
            <i
              className={counts[index] === top && counts[index] > 0 ? "peak" : ""}
              style={{ height: `${Math.max(4, (counts[index] / top) * 64)}px` }}
            />
            <span>{shortWeekdays[weekdayOf(date)]}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

const CELL = 22;
const CELL_GAP = 4;
function StreakPanel({ data }: { data: Statistics }) {
  const now = today();
  const { start, end } = data.activityRange;
  const counted = data.activity.filter(({ day }) => day >= start && day <= end && day <= now);
  const done = counted.reduce((sum, { count }) => sum + count, 0);
  const active = counted.filter(({ count }) => count > 0).length;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  for (const { day, count } of counted) byWeekday[weekdayOf(day)] += count;
  const topWeekday = Math.max(1, ...byWeekday);
  const months: { label: string; column: number }[] = [];
  data.activity.forEach(({ day }, index) => {
    if (index % 7 || day > end) return;
    const label = `Th${Number(day.slice(5, 7))}`;
    if (months.at(-1)?.label === label) return;
    // Like GitHub, a month that only shows for a column or two gives its label to the next one.
    if (months.length && index / 7 - months.at(-1)!.column < 3) months.pop();
    months.push({ label, column: index / 7 });
  });
  const level = (count: number) => (count >= 4 ? "l4" : count === 3 ? "l3" : count === 2 ? "l2" : count === 1 ? "l1" : "");
  const hasFuture = end > now;
  return (
    <section className="panel data-panel streak-panel">
      <div className="streak-summary">
        <span className="streak-flame">
          <Icon name="flame" size={22} />
        </span>
        <div>
          <h3>{data.streak} ngày hoàn thành liên tiếp</h3>
          <p>
            {formatDate(start)} – {formatDate(end)} · {done} hạn nộp đã xong trong {active} ngày
          </p>
        </div>
      </div>
      <div className="streak-body">
        <div className="contrib-scroll">
          <div className="contrib" style={{ "--cell": `${CELL}px`, "--cell-gap": `${CELL_GAP}px` } as CSSVariables}>
            <div className="contrib-months" aria-hidden="true">
              {months.map(({ label, column }) => (
                <span key={label + column} style={{ left: column * (CELL + CELL_GAP) }}>
                  {label}
                </span>
              ))}
            </div>
            <div className="contrib-days" aria-hidden="true">
              <span>T2</span><span /><span>T4</span><span /><span>T6</span><span /><span>CN</span>
            </div>
            <div className="contrib-cells" role="img" aria-label={`Hoạt động từ ${formatDate(start)} đến ${formatDate(end)}: ${done} hạn nộp đã xong trong ${active} ngày`}>
              {data.activity.map(({ day, count }) => {
                const outside = day < start || day > end;
                const future = !outside && day > now;
                const label = outside
                  ? undefined
                  : `${weekdayNames[weekdayOf(day)]}, ${formatDate(day).slice(0, 5)}: ${
                      future ? "chưa tới" : count ? `${count} hạn nộp đã xong` : "không có hạn nộp nào xong"
                    }`;
                return (
                  <i
                    key={day}
                    className={[outside ? "blank" : future ? "future" : level(count), day === now ? "today" : ""].join(" ").trim()}
                    title={label}
                  />
                );
              })}
            </div>
            <div className="contrib-foot">
              <span>{hasFuture ? "Ô viền nét đứt: ngày còn lại" : ""}</span>
              <span className="contrib-legend" aria-hidden="true">
                Ít <i /> <i className="l1" /> <i className="l2" /> <i className="l3" /> <i className="l4" /> Nhiều
              </span>
            </div>
          </div>
        </div>
        <dl className="streak-facts">
          <div><dt>Chuỗi hiện tại</dt><dd>{data.streak} <small>ngày</small></dd></div>
          <div><dt>Chuỗi dài nhất</dt><dd>{data.longestStreak} <small>ngày</small></dd></div>
          <div><dt>Ngày có hoạt động</dt><dd>{active} <small>/ {counted.length} ngày</small></dd></div>
          <div><dt>Đã hoàn thành</dt><dd>{done} <small>hạn nộp</small></dd></div>
          <div className="wide">
            <dt>Hay làm xong vào</dt>
            <dd className="weekday-bars" role="img" aria-label={shortWeekdays.map((name, index) => `${name}: ${byWeekday[index]}`).join(", ")}>
              {byWeekday.map((value, index) => (
                <span key={index}>
                  <b style={{ height: `${Math.max(3, (value / topWeekday) * 36)}px`, opacity: value ? 1 : 0.3 }} />
                  {shortWeekdays[index]}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function StatisticsView({
  data,
  period,
  setPeriod,
}: {
  data: Statistics;
  period: string;
  setPeriod: (value: string) => void;
}) {
  const statuses: [DeadlineStatus, string][] = [
    ["completed", "Hoàn thành"],
    ["in_progress", "Đang làm"],
    ["pending", "Chưa làm"],
    ["overdue", "Quá hạn"],
  ];
  const weekTop = Math.max(1, ...data.weeks.map((week) => week.total));
  const rate = percent(data.counts.completed, data.total);
  return (
    <>
      <div className="segmented period-toggle" role="group" aria-label="Khoảng thống kê">
        {Object.entries({ semester: "Học kỳ này", recent: "30 ngày gần nhất" }).map(
          ([key, title]) => (
            <button
              key={key}
              className={period === key ? "active" : ""}
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {title}
            </button>
          ),
        )}
      </div>
      <section className="stat-tiles">
        <div className="hero">
          <strong><RollingNumber value={`${rate}%`} /></strong>
          <span>
            {data.counts.completed} trên {data.total} hạn nộp đã hoàn thành
          </span>
        </div>
        <div>
          <strong className="good"><RollingNumber value={data.onTime} /></strong>
          <span>Xong đúng hạn</span>
        </div>
        <div>
          <strong className="warn"><RollingNumber value={data.late} /></strong>
          <span>Xong nhưng trễ hạn</span>
        </div>
        <div>
          <strong><RollingNumber value={`${data.streak} ngày`} /></strong>
          <span>Hoàn thành liên tiếp</span>
        </div>
      </section>
      <section className="panel data-panel">
        <h3>Trạng thái {data.total} hạn nộp</h3>
        <div
          className="status-bar"
          role="img"
          aria-label={statuses
            .map(([key, label]) => `${label} ${data.counts[key]}`)
            .join(", ")}
        >
          {statuses.map(([key, label]) =>
            data.counts[key] ? (
              <i
                key={key}
                className={key}
                title={`${label}: ${data.counts[key]}`}
                style={{ flexGrow: data.counts[key] }}
              />
            ) : null,
          )}
        </div>
        <div className="status-summary">
          {statuses.map(([key, label]) => (
            <span key={key}>
              <i className={key} />
              {label} <strong>{data.counts[key]}</strong>
            </span>
          ))}
        </div>
      </section>
      <div className="dashboard-columns statistics-columns">
        <section className="panel data-panel">
          <div className="panel-head">
            <h3>Tỷ lệ hoàn thành theo tuần</h3>
            <div className="chart-legend">
              <span>
                <i className="done" />
                Đã xong
              </span>
              <span>
                <i />
                Tổng hạn trong tuần
              </span>
            </div>
          </div>
          <div className="week-bars">
            {data.weeks.map((week) => {
              const label = `${formatDate(week.start).slice(0, 5)} – ${formatDate(week.end).slice(0, 5)}`;
              return (
                <div
                  key={week.start}
                  title={`${label}: ${week.completed}/${week.total}`}
                  aria-label={`${label}: hoàn thành ${week.completed} trên ${week.total}`}
                  role="img"
                >
                  <b>
                    {week.completed}/{week.total}
                  </b>
                  <span className="bar" style={{ height: `${(week.total / weekTop) * 180}px` }}>
                    <i style={{ height: `${percent(week.completed, week.total)}%` }} />
                  </span>
                  <small>{label}</small>
                </div>
              );
            })}
          </div>
        </section>
        <SubjectProgress data={data} title="Hạn nộp đã xong theo môn" />
        <StreakPanel data={data} />
      </div>
    </>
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
  const agenda = useApiQuery<CalendarItem[]>(
    param("/calendar", { semesterId: term?.id, from: now, to: shiftDate(now, 7) }),
  );
  // The overview waits for the agenda too, or it would claim an empty day while loading.
  const data = statistics || agenda.data || agenda.error ? report.data : null;
  const waited = useWaited(!data);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const ready = Boolean(term && subjects.length);
  return (
    <div className={`content-page ${statistics ? "statistics-page" : "overview-page"}`}>
      <Heading
        title={statistics ? "Thống kê học tập" : `Chào ${user.name}`}
        text={
          statistics
            ? term?.name
            : term
              ? `${weekdayNames[weekdayOf(now)]}, ${formatDate(now)} · ${term.name}`
              : "Bắt đầu bằng cách tạo học kỳ hoặc nạp dữ liệu mẫu."
        }
      >
        {!statistics && ready && (
          <>
            <button className="secondary-btn" onClick={() => onAdd("events", null, now)}>
              Thêm sự kiện
            </button>
            <button className="primary-btn" onClick={() => onAdd("deadlines")}>
              Thêm deadline
            </button>
          </>
        )}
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
        <p className="page-note">
          Deadline đã hoàn thành được tính theo ngày hoàn thành; deadline chưa
          hoàn thành được tính theo hạn nộp.
        </p>
      )}
      {data && report.error && <Waiting resource={report} />}
      {!data ? (
        <Waiting resource={report} shape="overview" />
      ) : statistics ? (
        <Reveal on={waited}><StatisticsView data={data} period={period} setPeriod={setPeriod} /></Reveal>
      ) : (
        <Reveal on={waited}>
          <StatStrip data={data} />
          <div className="overview-columns">
            <TodayAgenda items={agenda.data ?? []} day={now} onOpen={onOpen} />
            <div className="overview-side">
              <section className="panel data-panel">
                <h3>Nên làm tiếp</h3>
                {data.recommendations.length ? (
                  <ol className="next-list">
                    {data.recommendations.map((item) => (
                      <li key={item.id}>
                        <button onClick={() => onOpen(item.id)} style={{ "--event": item.color } as CSSVariables}>
                          <strong>{item.title}</strong>
                          <span>
                            {item.subjectName} · {dueNote(item, now)} · ưu tiên{" "}
                            {labels.priority[item.priority].toLocaleLowerCase("vi-VN")}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <Empty>Chưa có deadline cần xử lý.</Empty>
                )}
              </section>
              <section className="panel data-panel">
                <div className="panel-head">
                  <h3>Tiến độ học kỳ</h3>
                  <b className="completion-number"><RollingNumber value={`${percent(data.counts.completed, data.total)}%`} /></b>
                </div>
                <div className="progress-split" role="img" aria-label={`${data.onTime} đúng hạn, ${data.late} trễ hạn, ${data.total - data.counts.completed} chưa xong`}>
                  <i className="on-time" style={{ width: `${(data.onTime / Math.max(1, data.total)) * 100}%` }} />
                  <i className="late" style={{ width: `${(data.late / Math.max(1, data.total)) * 100}%` }} />
                </div>
                <div className="status-summary plain">
                  <span><i className="completed" />{data.onTime} đúng hạn</span>
                  <span><i className="late" />{data.late} trễ hạn</span>
                  <span><i className="pending" />{data.total - data.counts.completed} chưa xong</span>
                </div>
              </section>
              <WeekAhead items={agenda.data ?? []} day={now} />
            </div>
          </div>
          <SubjectProgress data={data} title="Hạn nộp theo môn" />
        </Reveal>
      )}
    </div>
  );
}

function DeadlineGroup({ title, count, collapsed, children }: { title: string; count: number; collapsed: boolean; children: ReactNode }) {
  if (!title) return <div className="deadline-group">{children}</div>;
  const heading = <h4>{title} <span>{count}</span></h4>;
  return collapsed ? (
    <details className="deadline-group past">
      <summary>{heading}</summary>
      {children}
    </details>
  ) : (
    <div className="deadline-group">
      {heading}
      {children}
    </div>
  );
}

const PAST_GROUP = "Đã hoàn thành trước đây";
function groupDeadlines(items: Deadline[], byDay: boolean): [string, Deadline[]][] {
  if (!byDay) return [["", items]];
  const now = today();
  const groups = new Map<string, Deadline[]>();
  const overdue = items.filter((item) => item.status === "overdue");
  if (overdue.length) groups.set("Quá hạn", overdue);
  const done: Deadline[] = [];
  for (const item of items) {
    if (item.status === "overdue") continue;
    const day = item.due.slice(0, 10);
    const diff = daysBetween(now, day);
    if (diff < 0) { done.push(item); continue; }
    const name =
      diff === 0 ? "Hôm nay"
        : diff === 1 ? "Ngày mai"
          : `${weekdayNames[weekdayOf(day)]}, ${formatDate(day)}`;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  if (done.length) groups.set(PAST_GROUP, done);
  return [...groups];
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
  const waited = useWaited(!result.data);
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
    if (!(await confirmDialog({ title: `Áp dụng “${batchLabels[operation]}” cho ${selected.length} deadline đã chọn?`, confirmLabel: 'Áp dụng' }))) return;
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
      <div className="quick-filters" role="group" aria-label="Lọc nhanh">
        {([
          ["Hôm nay", { period: "today" }],
          ["7 ngày tới", { period: "next7", status: "open" }],
          ["Chưa hoàn thành", { status: "open" }],
          ["Quá hạn", { status: "overdue" }],
          ["Ưu tiên cao", { priority: "high" }],
        ] as [string, Partial<typeof initialFilters>][]).map(([title, value]) => {
          const active = Object.entries(initialFilters).every(([key, fallback]) =>
            key === "sort" || filters[key as keyof typeof initialFilters] === (value[key as keyof typeof initialFilters] ?? fallback),
          );
          return (
            <button key={title} className={active ? "active" : ""} aria-pressed={active} onClick={() => quick(value)}>
              {title}
            </button>
          );
        })}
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
        <Reveal on={waited}><div className="panel data-panel">
          <div className="panel-head">
            <h3>{result.data.length} deadline</h3>
            {!!rows.length && <button type="button" className="secondary-btn" disabled={batch.isPending} onClick={() => {
              setChoosing(!choosing);
              setChecked(new Map());
            }}>{choosing ? 'Thoát chế độ chọn' : 'Chọn nhiều deadline'}</button>}
          </div>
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
          {groupDeadlines(result.data, filters.sort === "due").map(([group, items]) => (
            <DeadlineGroup key={group || "all"} title={group} count={items.length} collapsed={group === PAST_GROUP}>
              {items.map((item) => (
                <div className={`deadline-record ${item.status}`} key={item.id}>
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
                    onClick={(event) => {
                      if (item.status !== "completed") popDots(event.currentTarget);
                      onStatus(
                        item.id,
                        item.status === "completed" ? "in_progress" : "completed",
                        item.version,
                      );
                    }}
                  >
                    <Icon name="check" size={15} />
                  </button>}
                  <DeadlineLine item={item} onOpen={onOpen} />
                  <span className={`deadline-priority ${item.priority}`}>
                    {labels.type[item.type]} · Ưu tiên {labels.priority[item.priority].toLocaleLowerCase("vi-VN")}
                  </span>
                  <span className="deadline-progress-label">
                    <Meter value={item.progress} color={item.color} />
                    {item.progress}%
                  </span>
                </div>
              ))}
            </DeadlineGroup>
          ))}
        </div></Reveal>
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
  const report = useApiQuery<Statistics>(param("/statistics/overview", { semesterId: term?.id }));
  const open = useApiQuery<Deadline[]>(param("/deadlines", { semesterId: term?.id, status: "open", sort: "due" }));
  const now = today();
  const match = subjects.filter((course) =>
    `${course.name} ${course.code}`
      .toLocaleLowerCase("vi-VN")
      .includes(search.trim().toLocaleLowerCase("vi-VN")),
  );
  const weekly = subjects.reduce((sum, course) => sum + course.slots.length, 0);
  return (
    <div className="content-page">
      <Heading
        title="Môn học"
        text={term ? `${subjects.length} môn · ${weekly} buổi học mỗi tuần · ${term.name}` : undefined}
      >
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
        {match.map((course) => {
          const stats = report.data?.subjects.find((item) => item.id === course.id);
          const next = open.data?.find((item) => item.subjectId === course.id && item.status !== "overdue");
          const topics = course.note.includes("•")
            ? course.note.split("•").map((topic) => topic.trim()).filter(Boolean)
            : [];
          return (
            <section
              className="subject-card panel"
              key={course.id}
              style={{ "--subject": course.color } as CSSVariables}
            >
              <header>
                <span className="subject-code">{course.code}</span>
                <h3>{course.name}</h3>
                {course.lecturer && <p>{course.lecturer}</p>}
              </header>
              <div className="subject-body">
                <ul className="slot-list">
                  {course.slots.map((slot) => (
                    <li key={`${slot.weekday}-${slot.start}`}>
                      <b>{slot.weekday === 7 ? "CN" : `Thứ ${slot.weekday + 1}`}</b>
                      <span>
                        {slot.start} – {slot.end} · {slot.location || course.location || labels.delivery[slot.delivery]}
                        {slot.delivery !== "campus" && slot.location ? ` · ${labels.delivery[slot.delivery].toLocaleLowerCase("vi-VN")}` : ""}
                      </span>
                    </li>
                  ))}
                  {!course.slots.length && course.location && <li><span>{course.location}</span></li>}
                </ul>
                {topics.length ? (
                  <div className="topic-list">
                    {topics.map((topic) => <span key={topic}>{topic}</span>)}
                  </div>
                ) : course.note ? (
                  <p className="subject-note">{course.note}</p>
                ) : null}
                {stats && stats.total > 0 && (
                  <div className="subject-meter">
                    <div>
                      <span>Hạn nộp đã xong</span>
                      <strong>{stats.completed}/{stats.total}</strong>
                    </div>
                    <Meter value={percent(stats.completed, stats.total)} color={course.color} />
                  </div>
                )}
                {next && (
                  <p className="subject-next">
                    Hạn gần nhất
                    <strong>{next.title}</strong>
                    {dueNote(next, now)}
                  </p>
                )}
              </div>
              <div className="record-actions flex items-center gap-2 flex-wrap">
                <Link to={`/deadlines?subjectId=${encodeURIComponent(course.id)}`}>Xem deadline</Link>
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
          );
        })}
        {!!term && !search && (
          <button className="subject-add" onClick={() => onAdd("subjects")}>
            <Icon name="plus" size={22} />
            Thêm môn học khác
          </button>
        )}
      </div>
      {!match.length && <Empty>Chưa có môn học phù hợp.</Empty>}
    </div>
  );
}

function SemesterTimeline({ terms }: { terms: Semester[] }) {
  if (!terms.length) return null;
  const now = today();
  const first = terms.reduce((min, term) => (term.start < min ? term.start : min), terms[0].start).slice(0, 7) + "-01";
  const lastEnd = terms.reduce((max, term) => (term.end > max ? term.end : max), terms[0].end);
  const endMonth = new Date(lastEnd.slice(0, 7) + "-01T00:00Z");
  endMonth.setUTCMonth(endMonth.getUTCMonth() + 1);
  const last = endMonth.toISOString().slice(0, 10);
  const span = Math.max(1, daysBetween(first, last));
  const at = (day: string) => (daysBetween(first, day) / span) * 100;
  const months: string[] = [];
  for (const cursor = new Date(first + "T00:00Z"); cursor.toISOString().slice(0, 10) < last; cursor.setUTCMonth(cursor.getUTCMonth() + 1))
    months.push(cursor.toISOString().slice(0, 10));
  const order = { archived: 0, current: 1, upcoming: 2 } as const;
  return (
    <section className="panel data-panel semester-timeline" aria-label="Dòng thời gian các học kỳ">
      <h3>Dòng thời gian</h3>
      <div className="timeline-track">
        <div className="timeline-months">
          {months.map((month) => (
            <span key={month} style={{ left: `${at(month)}%` }}>
              {month.slice(5, 7) === "01" || month === first
                ? `T${Number(month.slice(5, 7))} · ${month.slice(0, 4)}`
                : `T${Number(month.slice(5, 7))}`}
            </span>
          ))}
        </div>
        {[...terms].sort((a, b) => order[a.state] - order[b.state] || a.start.localeCompare(b.start)).map((term) => {
          const elapsed = term.state === "current"
            ? Math.min(100, Math.max(0, (daysBetween(term.start, now) / Math.max(1, daysBetween(term.start, term.end))) * 100))
            : 0;
          return (
            <div
              key={term.id}
              className={`timeline-bar ${term.state}`}
              style={{ left: `${at(term.start)}%`, width: `${Math.max(2, at(term.end) - at(term.start))}%` }}
              title={`${term.name}: ${formatDate(term.start)} – ${formatDate(term.end)}`}
            >
              {elapsed > 0 && <i style={{ width: `${elapsed}%` }} />}
              <span>{term.name}</span>
            </div>
          );
        })}
        {now >= first && now < last && (
          <div className="timeline-today" style={{ left: `${at(now)}%` }}>
            <span>Hôm nay</span>
          </div>
        )}
      </div>
    </section>
  );
}

function semesterNote(term: Semester, now: string) {
  const range = `${formatDate(term.start)} – ${formatDate(term.end)}`;
  if (term.state === "current" && now >= term.start && now <= term.end)
    return `${range} · còn ${daysBetween(now, term.end)} ngày`;
  if (term.state === "upcoming" && now < term.start)
    return `${range} · bắt đầu sau ${daysBetween(now, term.start)} ngày`;
  return range;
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
  const now = today();
  const order = { current: 0, upcoming: 1, archived: 2 } as const;
  const sorted = [...terms].sort((a, b) => order[a.state] - order[b.state] || b.start.localeCompare(a.start));
  const current = terms.find((term) => term.state === "current");
  return (
    <div className="content-page">
      <Heading
        title="Học kỳ"
        text={terms.length ? `${terms.length} học kỳ${current ? ` · đang học ${current.name}` : ""}` : undefined}
      >
        <button className="primary-btn" onClick={() => onAdd("semesters")}>
          Tạo học kỳ
        </button>
      </Heading>
      <SemesterTimeline terms={terms} />
      <div className="semester-list">
        {sorted.map((term) => (
          <section
            className={`semester-card panel ${term.state}`}
            key={term.id}
          >
            <span className="semester-tag">{term.state === "current" ? "Đang học" : labels.state[term.state]}</span>
            <div className="semester-banner">
              <strong>{term.name}</strong>
              <p>{semesterNote(term, now)}</p>
            </div>
            <div className="semester-details">
              <div>
                <strong>{term.subjectCount}</strong>
                <span>Môn học</span>
              </div>
              <div>
                <strong>
                  {term.completedCount}/{term.deadlineCount}
                </strong>
                <span>Deadline hoàn thành</span>
              </div>
              <Meter value={percent(term.completedCount, term.deadlineCount)} />
            </div>
            <div className="record-actions flex items-center gap-2 flex-wrap">
              <button
                className={term.state === "current" ? "primary-btn" : "secondary-btn"}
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
        <Waiting resource={result} shape="calendar" />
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
      ) : view === "week" ? (
        <WeekGrid
          days={Array.from({ length: 7 }, (_, index) => shiftDate(from, index))}
          items={items}
          onOpen={open}
          onMore={(day) => setCalendar({ date: day, view: "list" })}
        />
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

const minutesOf = (stamp: string) => Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));
const HOUR_HEIGHT = 56;

function WeekGrid({
  days,
  items,
  onOpen,
  onMore,
}: {
  days: string[];
  items: CalendarItem[];
  onOpen: (item: CalendarItem) => void;
  onMore: (day: string) => void;
}) {
  const now = today();
  const timed = items.filter(
    (item): item is Exclude<CalendarItem, { category: "deadline" }> => item.category !== "deadline",
  );
  const sameDay = timed.filter((item) => item.end && item.end.slice(0, 10) === item.start.slice(0, 10));
  const startHour = Math.min(7, ...sameDay.map((item) => Math.floor(minutesOf(item.start) / 60)));
  const endHour = Math.max(17, ...sameDay.map((item) => Math.ceil(minutesOf(item.end) / 60)));
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const clock = new Date(Date.now() + 7 * 3_600_000).toISOString();
  const nowMinutes = minutesOf(clock);
  return (
    <div className="week-grid panel">
      <div className="week-row week-head">
        <span />
        {days.map((day) => (
          <div key={day} className={day === now ? "today" : ""}>
            <span>{weekdayNames[weekdayOf(day)]}{day === now ? " · hôm nay" : ""}</span>
            <b>{day.slice(8)}</b>
          </div>
        ))}
      </div>
      <div className="week-row week-deadlines">
        <span>Hạn nộp</span>
        {days.map((day) => {
          const due = items.filter(
            (item): item is Extract<CalendarItem, { category: "deadline" }> =>
              item.category === "deadline" && item.start.slice(0, 10) === day,
          );
          return (
            <div key={day} className={day === now ? "today" : ""}>
              {due.slice(0, 3).map((item) => (
                <button
                  key={item.id}
                  className={item.status}
                  style={{ "--event": item.color } as CSSVariables}
                  title={`${item.start.slice(11, 16)} · ${item.title} · ${labels.status[item.status]}`}
                  onClick={() => onOpen(item)}
                >
                  {item.start.slice(11, 16)} {item.title}
                </button>
              ))}
              {due.length > 3 && (
                <button className="more" onClick={() => onMore(day)}>
                  +{due.length - 3} mục
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="week-row week-body" style={{ height: hours.length * HOUR_HEIGHT }}>
        <div className="week-hours">
          {hours.map((hour) => (
            <span key={hour} style={{ top: (hour - startHour) * HOUR_HEIGHT }}>
              {String(hour).padStart(2, "0")}:00
            </span>
          ))}
        </div>
        {days.map((day) => {
          const blocks = timed
            .filter((item) => item.start.slice(0, 10) === day)
            .sort((a, b) => a.start.localeCompare(b.start));
          const lanes: number[] = [];
          const placed = blocks.map((item) => {
            const start = minutesOf(item.start);
            const end = item.end && item.end.slice(0, 10) === day ? minutesOf(item.end) : endHour * 60;
            let lane = lanes.findIndex((last) => last <= start);
            if (lane < 0) lane = lanes.length;
            lanes[lane] = end;
            return { item, start, end, lane };
          });
          return (
            <div key={day} className={`week-day ${day === now ? "today" : ""}`}>
              {placed.map(({ item, start, end, lane }) => (
                <button
                  key={item.category + item.id}
                  className={`week-block ${item.category} ${item.category === "class" && item.exception?.action === "cancel" ? "cancelled" : ""}`}
                  style={{
                    "--event": item.color,
                    top: ((start - startHour * 60) / 60) * HOUR_HEIGHT,
                    height: Math.max(28, ((end - start) / 60) * HOUR_HEIGHT - 3),
                    left: `calc(${(lane / lanes.length) * 100}% + 3px)`,
                    width: `calc(${100 / lanes.length}% - 6px)`,
                  } as CSSVariables}
                  title={`${categoryLabel(item)} · ${item.title}`}
                  onClick={() => onOpen(item)}
                >
                  <strong>{item.title}</strong>
                  <span>
                    {item.start.slice(11, 16)} – {item.end?.slice(11, 16)}
                  </span>
                  {item.location && <span>{item.location}</span>}
                  {item.category !== "class" || item.exception ? <em>{categoryLabel(item)}</em> : null}
                </button>
              ))}
              {day === now && nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60 && (
                <i className="week-now" style={{ top: ((nowMinutes - startHour * 60) / 60) * HOUR_HEIGHT }} />
              )}
            </div>
          );
        })}
      </div>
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
    <Modal
      title={result.data?.title ?? "Chi tiết deadline"}
      onClose={onClose}
      className="detail-modal"
      style={result.data ? ({ "--subject": result.data.color } as CSSVariables) : undefined}
    >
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
        <Waiting resource={result} shape="detail" />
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
  const body = useRef<HTMLDivElement>(null);
  const cheered = useRef(false);
  const cheer = () => {
    if (cheered.current) return;
    cheered.current = true;
    window.setTimeout(() => {
      const card = body.current?.closest(".modal-card");
      if (card) confetti(card);
    }, 450);
  };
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
      if (action === "status" && result.status === "completed") cheer();
      onChanged(message);
    } catch (error) {
      setConflict(error instanceof RequestError && error.code === 'RECORD_CONFLICT');
      serverErrors(error, setError);
    }
  };
  return (
    <div ref={body} className="deadline-details" style={{ "--subject": item.color } as CSSVariables}>
      <div className="detail-tags">
        <span className="detail-subject">
          <i />
          {item.subjectCode ? `${item.subjectCode} · ` : ""}
          {item.subjectName}
        </span>
        <span className="detail-chip">{labels.type[item.type]}</span>
        <span className={`status-pill ${item.status}`}>{labels.status[item.status]}</span>
      </div>
      <dl className="detail-facts">
        <div className={item.status === "overdue" ? "alert" : ""}>
          <dt><Icon name="clock" size={15} />Hạn nộp</dt>
          <dd>{formatDateTime(item.due)}</dd>
          <small>
            {item.status === "completed"
              ? item.completedAt
                ? `xong ${formatDateTime(item.completedAt)}${item.onTime === false ? " · trễ hạn" : ""}`
                : "đã hoàn thành"
              : dueNote(item, today())}
          </small>
        </div>
        <div>
          <dt><Icon name="flag" size={15} />Ưu tiên</dt>
          <dd className={`priority-${item.priority}`}>{labels.priority[item.priority]}</dd>
          <small>nhắc trước {item.reminderDays} ngày</small>
        </div>
        <div>
          <dt><Icon name="spark" size={15} />Dự kiến</dt>
          <dd>{item.estimatedHours} giờ</dd>
          <small>thời gian làm bài</small>
        </div>
      </dl>
      <div className="detail-progress">
        <div>
          <strong>Tiến độ {item.progress}%</strong>
          {item.checklist.length > 0 && (
            <span>
              {item.checklist.filter((step) => step.done).length}/{item.checklist.length} bước đã xong
            </span>
          )}
        </div>
        <Meter value={item.progress} color={item.color} />
      </div>
      {(item.description || item.resourceUrl) && (
        <div className="detail-note">
          {item.description && <p className="preserve-lines whitespace-pre-wrap">{item.description}</p>}
          {item.resourceUrl && (
            <a href={item.resourceUrl} target="_blank" rel="noreferrer">
              <Icon name="book" size={15} />
              Mở tài liệu
            </a>
          )}
        </div>
      )}
      <fieldset className="schedule-fields detail-checklist">
        <legend>Checklist</legend>
        {steps.map((step, index) => (
          <div className="checklist-row u093-t" key={step.id}>
            <label>
              <input
                type="checkbox"
                {...register(`checklist.${index}.done`, {
                  onChange: (event) => {
                    if (!event.target.checked) return;
                    popDots(event.target);
                    if (getValues("checklist").every((entry) => entry.done)) cheer();
                  },
                })}
                disabled={busy}
              />{" "}
              <span><span className="u093-tx">{step.text}</span></span>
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
        if (!(await confirmDialog({ title: 'Tải bản mới?', body: 'Bản mới sẽ thay bản nháp checklist.', confirmLabel: 'Tải bản mới' }))) return;
        setReloading(true);
        try { const latest = await onReload(); draftVersion.current = latest.version; reset({ checklist: latest.checklist }); setConflict(false); }
        catch (error) { serverErrors(error, setError); }
        finally { setReloading(false); }
      }}>Tải bản mới</button>}
      <div className="record-actions detail-actions flex items-center gap-2 flex-wrap">
        <button
          className="primary-btn"
          disabled={busy}
          onClick={async () => {
            if (
              isDirty &&
              !(await confirmDialog({
                title: "Checklist có thay đổi chưa lưu",
                body: "Bỏ các thay đổi để đổi trạng thái deadline?",
                confirmLabel: "Bỏ thay đổi",
              }))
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
