import { useEffect, useRef, useState } from "react";
import {
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
  useSearchParams,
} from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  DeadlineDetail,
  EmailSettings,
  Notifications,
  Profile,
  ProfilePatch,
  Semester,
  Subject,
} from "@uniplan/contracts";
import type {
  AddRecord,
  ApiOptions,
  EditorState,
  Mutate,
  MutationResult,
  RecordId,
  RecordType,
} from "../ui-types";
import { Icon } from "../icons";
import { Picker, ProfileEditor, RecordEditor } from "../Editors";
import {
  CalendarPage,
  Dashboard,
  DeadlineDetails,
  DeadlinePage,
  Heading,
  SemesterPage,
  SubjectPage,
  Waiting,
} from "../Pages";
import { activeTerm, api, errorMessage, formatDateTime } from "../client";
import { useCurrentUser } from "./session";
import { useApiMutation, useApiQuery } from "../lib/queries";
import { clearPrivateCache, sessionKey } from "../lib/query-cache";
import { ProfilePage } from "../features/profile/ProfilePage";

const navigation = [
  ["dashboard", "Tổng quan", "grid"],
  ["calendar", "Lịch học tập", "calendar"],
  ["deadlines", "Deadline", "check"],
  ["subjects", "Môn học", "book"],
  ["semesters", "Học kỳ", "layers"],
  ["statistics", "Thống kê", "chart"],
  ["profile", "Hồ sơ & cài đặt", "user"],
] as const;
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("vi-VN");

export default function Workspace({
  detailId,
  background,
}: {
  detailId: string | null;
  background: boolean;
}) {
  const user = useCurrentUser();
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const selectedTerm = /^\d+$/.test(params.get("semesterId") ?? "")
    ? Number(params.get("semesterId"))
    : null;
  const setSelectedTerm = (id: number) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set("semesterId", String(id));
      return next;
    });
  const go = (page: string) => {
    const [path, search] = page.split("?");
    const next = new URLSearchParams(search);
    if (selectedTerm) next.set("semesterId", String(selectedTerm));
    navigate("/" + path + (next.size ? "?" + next : ""));
  };
  const route = { key: location.pathname.split("/")[1] };
  const client = useQueryClient();
  const mutation = useApiMutation<unknown>();
  const removing = useRef(false);
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
  });

  const [mobile, setMobile] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [profileEditor, setProfileEditor] = useState<
    "profile" | "password" | null
  >(null);
  const [notice, setNotice] = useState<{
    text: string;
    failed: boolean;
  } | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [query, setQuery] = useState("");
  const semesters = useApiQuery<Semester[]>("/semesters");
  const courses = useApiQuery<Subject[]>("/subjects");
  const notifications = useApiQuery<Notifications>("/notifications");
  const email = useApiQuery<EmailSettings>('/users/me/email');
  const terms = semesters.data ?? [];
  const term = activeTerm(terms, selectedTerm);
  useEffect(() => {
    if (
      semesters.data &&
      selectedTerm !== null &&
      !terms.some((item) => item.id === selectedTerm)
    ) {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete("semesterId");
          return next;
        },
        { replace: true },
      );
    }
  }, [semesters.data, selectedTerm, terms, setParams]);
  const subjects = (courses.data ?? []).filter(
    (item) => item.semesterId === term?.id,
  );

  useEffect(() => {
    setMobile(false);
    setNotificationOpen(false);
    setEditor(null);
    setProfileEditor(null);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => { setEditor(null); }, [detailId]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4400);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const feedback = (text: string, failed = false) =>
    setNotice({ text, failed });
  const changed = (message?: string) => {
    if (message) feedback(message);
  };
  const mutate: Mutate = async <T = void,>(
    path: string,
    options?: ApiOptions,
    message?: string,
  ): Promise<MutationResult<T>> => {
    try {
      const result = (await mutation.mutateAsync({
        path,
        options: options ?? {},
      })) as T;
      changed(message);
      return { ok: true, result };
    } catch (err) {
      feedback(errorMessage(err), true);
      return { ok: false };
    }
  };
  const remove = async (
    type: RecordType,
    item: { id: RecordId; version: number },
    prompt: string,
  ) => {
    if (removing.current) return false;
    removing.current = true;
    try {
      let message = prompt + '\nMục đã xóa có thể khôi phục trong Hồ sơ & cài đặt → Thùng rác.';
      if (type === 'subjects' || type === 'semesters') {
        const impact = await api<{ subjects: number; slots: number; deadlines: number; events: number }>(
          `/deletion-impact/${encodeURIComponent(item.id)}?kind=${type}`,
        );
        message += `\nẢnh hưởng: ${impact.subjects} môn, ${impact.slots} lịch tuần, ${impact.deadlines} deadline, ${impact.events} sự kiện.`;
      }
      if (!window.confirm(message)) return false;
      const { ok } = await mutate(
        `/${type}/${item.id}`,
        { method: "DELETE", version: item.version },
        "Đã xóa bản ghi",
      );
      if (ok && type === "deadlines") closeDetails();
      return ok;
    } catch (error) {
      feedback(errorMessage(error), true);
      return false;
    } finally {
      removing.current = false;
    }
  };
  const changeStatus = (
    id: RecordId,
    status: "pending" | "in_progress" | "completed",
    version: number,
  ) =>
    mutate<DeadlineDetail>(
      `/deadlines/${id}/status`,
      { method: "PATCH", data: { status }, version },
      status === "completed" ? "Đã hoàn thành deadline" : "Đã mở lại deadline",
    );
  const add: AddRecord = (type, item, day) => setEditor({ type, item, day });
  const openDetails = (id: RecordId) => {
    setNotificationOpen(false);
    navigate("/deadlines/" + id + location.search, {
      state: { background: location },
    });
  };
  const closeDetails = () => {
    if (background) navigate(-1);
    else go("deadlines");
  };
  const updateProfile = async (changes: ProfilePatch) => {
    await mutate<Profile>(
      "/users/me",
      { method: "PATCH", data: changes },
      "Đã lưu cài đặt",
    );
  };
  const signOut = async () => {
    try {
      await client.cancelQueries({ queryKey: ["user"] });
      await logout.mutateAsync();
      await clearPrivateCache(client);
      client.setQueryData(sessionKey, null);
      navigate("/login", { replace: true, state: { from: "/dashboard" } });
    } catch (error) {
      feedback(errorMessage(error), true);
    }
  };
  const pickTerm = (id: number) => navigate("/dashboard?semesterId=" + id);
  const activateTerm = async (id: number, version: number) => {
    if (
      (
        await mutate(
          `/semesters/${id}`,
          { method: "PATCH", data: { state: "current" }, version },
          "Đã đổi học kỳ hiện tại",
        )
      ).ok
    )
      setSelectedTerm(id);
  };
  const title =
    navigation.find(([key]) => key === route.key)?.[1] ?? "Tổng quan";
  const editorTermId =
    editor?.item && "semesterId" in editor.item
      ? editor.item.semesterId
      : term?.id;
  const editorSubjects = (courses.data ?? []).filter(
    (item) => item.semesterId === editorTermId,
  );
  const pageBusy = !semesters.data || !courses.data;
  return (
    <div className="app-shell backend-app">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <Icon name="calendar" />
          </div>
          <div>
            <strong>UniPlan</strong>
            <span>Lịch học sinh viên</span>
          </div>
          <button
            className="icon-btn side-close"
            onClick={() => setMobile(false)}
            aria-label="Đóng menu"
          >
            <Icon name="x" />
          </button>
        </div>
        <nav className="side-nav">
          {navigation.map(([key, label, icon]) => (
            <button
              key={key}
              className={route.key === key ? "active" : ""}
              aria-current={route.key === key ? "page" : undefined}
              onClick={() => {
                go(key);
                setMobile(false);
              }}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button onClick={signOut} disabled={logout.isPending}>
            <Icon name="logout" />
            <span>Đăng xuất</span>
          </button>
        </div>
      </aside>
      {mobile && <div onClick={() => setMobile(false)} className="scrim" />}
      <main className="main-content">
        <header className="topbar">
          <div className="top-title">
            <button
              className="icon-btn menu-btn"
              onClick={() => setMobile(true)}
              aria-label="Mở menu"
            >
              <Icon name="menu" />
            </button>
            <h1>{title}</h1>
          </div>
          <div className="top-actions">
            <form
              className="global-search"
              onSubmit={(event) => {
                event.preventDefault();
                go("deadlines?search=" + encodeURIComponent(query));
              }}
            >
              <Icon name="search" size={17} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm deadline"
                aria-label="Tìm deadline toàn ứng dụng"
              />
            </form>
            {term && (
              <Picker
                className="term-picker"
                aria-label="Học kỳ đang xem"
                options={Object.fromEntries(
                  terms.map((item) => [item.id, item.name]),
                )}
                value={term.id}
                onChange={(e) => setSelectedTerm(Number(e.target.value))}
              />
            )}
            <button
              className="icon-btn theme-control"
              onClick={() =>
                updateProfile({
                  theme: user.theme === "dark" ? "light" : "dark",
                })
              }
              aria-label="Đổi chế độ sáng tối"
            >
              <Icon name={user.theme === "dark" ? "sun" : "moon"} />
            </button>
            <div className="notification-wrap">
              <button
                className="icon-btn notification-btn"
                aria-label={`Thông báo (${notifications.data?.unread ?? 0} chưa đọc)`}
                aria-expanded={notificationOpen}
                onClick={() => setNotificationOpen(!notificationOpen)}
              >
                <Icon name="bell" />
                {Boolean(notifications.data?.unread) && <i />}
              </button>
              {notificationOpen && (
                <div className="popover notifications">
                  <div className="popover-head">
                    <strong>
                      Nhắc việc ({notifications.data?.unread ?? 0})
                    </strong>
                    <button
                      disabled={!notifications.data?.unread}
                      onClick={() =>
                        mutate("/notifications/read", { method: "POST" })
                      }
                    >
                      Đánh dấu đã đọc
                    </button>
                  </div>
                  {notifications.data?.items.length ? (
                    notifications.data.items.map((item) => (
                      <button
                        className={`notice reminder-item ${item.level === "soon" ? "" : "urgent"}`}
                        key={item.id}
                        onClick={() => {
                          if (!item.read)
                            mutate(`/notifications/${item.id}/read`, {
                              method: "POST",
                            });
                          openDetails(item.id);
                        }}
                      >
                        <span>
                          <Icon name="clock" size={15} />
                        </span>
                        <div>
                          <strong>{item.title}</strong>
                          <p>
                            {item.subject} · {formatDateTime(item.due)}
                          </p>
                          <small>
                            {item.level === "overdue"
                              ? "Quá hạn"
                              : item.level === "urgent"
                                ? "Còn dưới 24 giờ"
                                : "Sắp đến hạn"}
                            {!item.read && " · Chưa đọc"}
                          </small>
                        </div>
                      </button>
                    ))
                  ) : (
                    <p>{notifications.error || "Chưa có nhắc việc."}</p>
                  )}
                </div>
              )}
            </div>
            <button
              className="avatar-btn"
              onClick={() => go("profile")}
              aria-label="Hồ sơ cá nhân"
            >
              <span>{initials(user.name)}</span>
            </button>
          </div>
        </header>
        <div className="page-wrap">
          {!pageBusy && (semesters.error || courses.error) && (
            <Waiting resource={semesters.error ? semesters : courses} />
          )}
          {pageBusy ? (
            <Waiting resource={semesters.error ? semesters : courses} />
          ) : (
            <Outlet
              context={
                {
                  user,
                  terms,
                  term,
                  subjects,
                  add,
                  remove,
                  changeStatus,
                  openDetails,
                  activateTerm,
                  pickTerm,
                  updateProfile,
                  mutate,
                  setProfileEditor,
                  feedback,
                } satisfies WorkspaceContext
              }
            />
          )}
        </div>
      </main>
      {detailId && !editor && (
        <DeadlineDetails
          id={detailId}
          onClose={closeDetails}
          onAdd={add}
          onDelete={remove}
          onStatus={changeStatus}
          onChanged={changed}
        />
      )}
      {editor && (
        <RecordEditor
          editor={editor}
          term={term}
          terms={terms}
          subjects={editorSubjects}
          user={user}
          onClose={() => setEditor(null)}
          onSeriesSaved={count => {
            setEditor(null);
            changed(`Đã tạo ${count} deadline`);
          }}
          onSaved={(item, type) => {
            setEditor(null);
            if (type === "semesters") setSelectedTerm(Number(item.id));
            changed("Đã lưu thay đổi");
          }}
        />
      )}
      {profileEditor && (
        <ProfileEditor
          user={user}
          verifiedEmailChanges={email.data?.enabled}
          password={profileEditor === "password"}
          onClose={() => setProfileEditor(null)}
          onSaved={() => {
            setProfileEditor(null);
            changed("Đã cập nhật tài khoản");
          }}
        />
      )}
      {notice && (
        <div
          className={`toast ${notice.failed ? "error-toast" : ""}`}
          role={notice.failed ? "alert" : "status"}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

interface WorkspaceContext {
  user: Profile;
  terms: Semester[];
  term?: Semester;
  subjects: Subject[];
  add: AddRecord;
  remove: (
    type: RecordType,
    item: { id: RecordId; version: number },
    prompt: string,
  ) => Promise<boolean>;
  changeStatus: (
    id: RecordId,
    status: "pending" | "in_progress" | "completed",
    version: number,
  ) => Promise<unknown>;
  openDetails: (id: RecordId) => void;
  activateTerm: (id: number, version: number) => Promise<void>;
  pickTerm: (id: number) => void;
  updateProfile: (changes: ProfilePatch) => Promise<void>;
  mutate: Mutate;
  setProfileEditor: (kind: "profile" | "password") => void;
  feedback: (text: string, failed?: boolean) => void;
}
export function WorkspacePage({
  page,
}: {
  page: (typeof navigation)[number][0];
}) {
  const c = useOutletContext<WorkspaceContext>();
  if (page === "dashboard" || page === "statistics")
    return (
      <Dashboard
        statistics={page === "statistics"}
        term={c.term}
        user={c.user}
        onOpen={c.openDetails}
        onAdd={c.add}
        subjects={c.subjects}
        onMutate={c.mutate}
      />
    );
  if (page === "deadlines")
    return (
      <DeadlinePage
        term={c.term}
        subjects={c.subjects}
        onAdd={c.add}
        onOpen={c.openDetails}
        onStatus={c.changeStatus}
      />
    );
  if (page === "subjects")
    return (
      <SubjectPage
        subjects={c.subjects}
        term={c.term}
        onAdd={c.add}
        onDelete={c.remove}
      />
    );
  if (page === "semesters")
    return (
      <SemesterPage
        terms={c.terms}
        onAdd={c.add}
        onActivate={c.activateTerm}
        onPick={c.pickTerm}
        onDelete={c.remove}
      />
    );
  if (page === "calendar")
    return (
      <CalendarPage
        term={c.term}
        onOpen={c.openDetails}
        onAdd={c.add}
        onDelete={c.remove}
      />
    );
  return (
    <ProfilePage
      user={c.user}
      onUpdate={c.updateProfile}
      onEdit={c.setProfileEditor}
      onMutate={c.mutate}
      onError={(text) => c.feedback(text, true)}
    />
  );
}
