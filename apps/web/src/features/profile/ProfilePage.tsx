import { useState } from "react";
import type { ChangeEvent } from "react";
import type {
  ImportSource,
  AuthMethods,
  EmailSettings,
  LegacySnapshot,
  Profile,
  ProfilePatch,
} from "@uniplan/contracts";
import type { Mutate } from "../../ui-types";
import { Picker } from "../../Editors";
import { Heading } from "../../Pages";
import { errorMessage, isRecord, reminderDays } from "../../client";
import { useApiQuery } from "../../lib/queries";
import demo from "../../../../../database/demo.json";
import { GoogleSignIn } from '../auth/GoogleSignIn';
import { SnapshotRestore } from './SnapshotRestore';
import { TrashPanel } from './TrashPanel';
import { EmailPanel } from './EmailPanel';
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toLocaleUpperCase("vi-VN");

function browserSnapshot() {
  try {
    const deadlines: unknown = JSON.parse(
      window.localStorage.getItem("uniplan-deadlines") ?? "null",
    );
    return Array.isArray(deadlines) &&
      deadlines.length &&
      deadlines.every(isRecord)
      ? { deadlines, subjects: demo.subjects }
      : null;
  } catch {
    return null;
  }
}

export function ProfilePage({
  user,
  onUpdate,
  onEdit,
  onMutate,
  onError,
}: {
  user: Profile;
  onUpdate: (changes: ProfilePatch) => Promise<void>;
  onEdit: (kind: "profile" | "password") => void;
  onMutate: Mutate;
  onError: (message: string) => void;
}) {
  const imports = useApiQuery<ImportSource[]>("/imports");
  const methods = useApiQuery<AuthMethods>('/users/me/auth-methods');
  const email = useApiQuery<EmailSettings>('/users/me/email');
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<LegacySnapshot | null>(
    browserSnapshot,
  );
  const load = async (kind: ImportSource, data?: LegacySnapshot | null) => {
    setBusy(true);
    try {
      await onMutate(
        "/imports/" + kind,
        { method: "POST", data },
        kind === "demo" ? "Đã nạp học kỳ mẫu" : "Đã nhập deadline từ bản cũ",
      );
    } finally {
      setBusy(false);
    }
  };
  const readBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024)
        throw new Error("Tệp sao lưu vượt quá 1 MB.");
      const parsed: unknown = JSON.parse(await file.text());
      if (
        !isRecord(parsed) ||
        !Array.isArray(parsed.deadlines) ||
        !Array.isArray(parsed.subjects) ||
        parsed.version ||
        !parsed.deadlines.every(isRecord) ||
        !parsed.subjects.every(isRecord)
      )
        throw new Error("Hãy chọn bản sao lưu JSON từ phiên bản frontend cũ.");
      setSnapshot({ deadlines: parsed.deadlines, subjects: parsed.subjects });
    } catch (err) {
      onError(
        err instanceof SyntaxError
          ? "Tệp JSON không hợp lệ."
          : errorMessage(err),
      );
    }
  };
  return (
    <div className="content-page">
      <Heading title="Hồ sơ & cài đặt" />
      <div className="settings-grid">
        <div className="settings-side">
          <section className="panel profile-card data-panel">
            <div className="profile-avatar">{initials(user.name)}</div>
            <div>
              <h3>{user.name}</h3>
              {user.program && <p>{user.program}</p>}
            </div>
            <p className="profile-email">{user.email}</p>
            {email.data && methods.data && <EmailPanel settings={email.data} hasPassword={methods.data.password} />}
            <div className="record-actions flex items-center gap-2 flex-wrap">
              <button className="primary-btn" onClick={() => onEdit("profile")}>
                Chỉnh sửa hồ sơ
              </button>
              {methods.data?.password && <button className="secondary-btn" onClick={() => onEdit("password")}>
                Đổi mật khẩu
              </button>}
            </div>
            {methods.error && <p className="form-error" role="alert">{methods.error}</p>}
          </section>
          {methods.data && <section className="panel data-panel google-account">
            <h3>Đăng nhập bằng Google</h3>
            <p>{methods.data.google ? 'Đã liên kết tài khoản Google' : 'Liên kết Google để đăng nhập nhanh hơn.'}</p>
            {!methods.data.google && <GoogleSignIn linking onSuccess={async () => { await Promise.all([methods.refetch(), email.refetch()]); }} />}
            {!methods.data.password && <p>Bạn đang đăng nhập bằng Google.</p>}
          </section>}
        </div>
        <div className="settings-stack">
          <section className="panel data-panel">
            <h3>Tùy chọn</h3>
            <div className="setting-row">
              <div>
                <label htmlFor="setting-theme">Giao diện</label>
                <small>Chế độ tối dễ nhìn hơn khi học buổi tối.</small>
              </div>
              <Picker
                id="setting-theme"
                options={{ light: "Sáng", dark: "Tối" }}
                value={user.theme}
                onChange={(event) =>
                  onUpdate({
                    theme: event.target.value === "dark" ? "dark" : "light",
                  })
                }
              />
            </div>
            <div className="setting-row">
              <div>
                <label htmlFor="setting-reminders">Nhắc việc trong ứng dụng</label>
                <small>Hiện nhắc việc ở chuông thông báo khi hạn nộp sắp đến.</small>
              </div>
              <input
                id="setting-reminders"
                type="checkbox"
                className="toggle"
                checked={user.notificationsEnabled}
                onChange={(event) =>
                  onUpdate({ notificationsEnabled: event.target.checked })
                }
              />
            </div>
            <div className="setting-row">
              <div>
                <label htmlFor="setting-reminder-days">Mốc nhắc mặc định</label>
                <small>Áp dụng cho deadline mới tạo.</small>
              </div>
              <Picker
                id="setting-reminder-days"
                options={{ 1: "1 ngày", 3: "3 ngày", 7: "7 ngày" }}
                value={user.reminderDays}
                onChange={(event) =>
                  onUpdate({ reminderDays: reminderDays(event.target.value) })
                }
              />
            </div>
          </section>
          <section className="panel data-panel">
            <h3>Dữ liệu</h3>
            <div className="setting-row">
              <div>
                <strong>Xuất dữ liệu</strong>
                <small>CSV để mở bằng bảng tính, JSON để sao lưu, ICS để thêm vào ứng dụng lịch.</small>
              </div>
              <div className="record-actions flex items-center gap-2 flex-wrap">
                {["csv", "json", "ics"].map((format) => (
                  <a
                    href={"/api/exports/" + format}
                    className="secondary-btn"
                    key={format}
                  >
                    Tải {format.toUpperCase()}
                  </a>
                ))}
              </div>
            </div>
            <div className="setting-row">
              <div>
                <strong>Dữ liệu mẫu</strong>
                <small>Nạp ba học kỳ có môn, lịch học, sự kiện, deadline và checklist để chạy thử.</small>
              </div>
              <button
                className="secondary-btn"
                disabled={busy || !imports.data || imports.data.includes("demo")}
                onClick={() => load("demo")}
              >
                {imports.data?.includes("demo")
                  ? "Đã nạp dữ liệu mẫu"
                  : "Nạp bộ mẫu"}
              </button>
            </div>
            <div className="setting-row stacked">
              <div>
                <strong>Nhập deadline từ bản cũ</strong>
                <small>Chọn bản sao lưu JSON hoặc dùng dữ liệu đã lưu từ phiên bản cũ trong trình duyệt này.</small>
              </div>
              <div className="inline-form">
                <input
                  type="file"
                  accept=".json,application/json"
                  aria-label="Bản sao lưu phiên bản cũ"
                  onChange={readBackup}
                />
                <button
                  className="secondary-btn"
                  disabled={
                    busy ||
                    !snapshot?.deadlines.length ||
                    !imports.data ||
                    imports.data.includes("browser")
                  }
                  onClick={() => load("browser", snapshot)}
                >
                  Nhập {snapshot?.deadlines.length ?? 0} deadline
                </button>
              </div>
              {imports.data?.includes("browser") && (
                <p>Tài khoản này đã nhập dữ liệu từ bản cũ.</p>
              )}
              {imports.error && <p className="form-error">{imports.error}</p>}
            </div>
          </section>
          <SnapshotRestore />
          <TrashPanel />
        </div>
      </div>
    </div>
  );
}
