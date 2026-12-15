import { useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  HTMLInputTypeAttribute,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import type { Control, FieldErrors, UseFormRegister } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Profile, Semester } from "@uniplan/contracts";
import type { EditableRecord, RecordEditorProps, RecordType } from "./ui-types";
import { Icon } from "./icons";
import { confirmDialog } from "./ui/ConfirmDialog";
import { api, errorMessage, formatDateTime, RequestError, labels, today, shiftDate } from "./client";
import { useApiMutation } from "./lib/queries";
import {
  profileFormSchema,
  recordFormSchema,
  recordPayload,
  serverErrors,
} from "./lib/forms";
import type { ProfileForm, RecordForm } from "./lib/forms";

export function Field({
  label,
  full,
  children,
  error,
}: {
  label: string;
  full?: boolean;
  children: ReactNode;
  error?: string;
}) {
  return (
    <label className={full ? "full" : undefined}>
      <span>{label}</span>
      {children}
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </label>
  );
}

export function Picker({
  options,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  options: Record<string, string>;
}) {
  return (
    <select {...props}>
      {Object.entries(options).map(([value, label]) => (
        <option value={value} key={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function Modal({
  title,
  onClose,
  children,
  className = "",
  style,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const card = useRef<HTMLElement>(null);
  const previousFocus = useRef(document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab' || !card.current) return;
      const focusable = [...card.current.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
        .filter(element => !element.hidden && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden');
      const first = focusable[0], last = focusable.at(-1);
      if (!first) { event.preventDefault(); card.current.focus(); }
      else if (event.shiftKey && (document.activeElement === first || document.activeElement === card.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", handler);
    if (card.current && !card.current.contains(document.activeElement)) card.current.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", handler);
      const previous = previousFocus.current;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div
      className="modal-layer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={card}
        tabIndex={-1}
        className={`modal-card backend-modal ${className}`.trim()}
        style={style}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button
            className="icon-btn"
            type="button"
            onClick={onClose}
            aria-label="Đóng"
          >
            <Icon name="x" />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

type ScalarField = Exclude<keyof RecordForm, "slots">;
const emptyForm: RecordForm = {
  name: "",
  start: "",
  end: "",
  state: "",
  semesterId: "",
  code: "",
  lecturer: "",
  location: "",
  color: "",
  note: "",
  slots: [],
  subjectId: "",
  title: "",
  type: "",
  dueAt: "",
  priority: "",
  progress: 0,
  estimatedHours: 1,
  reminderDays: 3,
  description: "",
  resourceUrl: "",
  kind: "",
  startAt: "",
  endAt: "",
};
const definitions: Record<
  RecordType,
  {
    name: string;
    initial: (
      term: Semester | undefined,
      subjects: RecordEditorProps["subjects"],
      user: Profile,
      day?: string,
    ) => Partial<RecordForm>;
  }
> = {
  semesters: {
    name: "học kỳ",
    initial: () => ({
      name: "",
      start: today(),
      end: shiftDate(today(), 100),
      state: "current",
    }),
  },
  subjects: {
    name: "môn học",
    initial: (term) => ({
      semesterId: term?.id ?? "",
      name: "",
      code: "",
      lecturer: "",
      location: "",
      color: "#6366f1",
      note: "",
      slots: [],
    }),
  },
  deadlines: {
    name: "deadline",
    initial: (_, subjects, user) => ({
      subjectId: subjects[0]?.id ?? "",
      title: "",
      type: "assignment",
      dueAt: today() + "T23:59",
      priority: "medium",
      progress: 0,
      estimatedHours: 1,
      reminderDays: user.reminderDays,
      description: "",
      resourceUrl: "",
    }),
  },
  events: {
    name: "sự kiện",
    initial: (_, subjects, _user, day) => ({
      subjectId: subjects[0]?.id ?? "",
      title: "",
      kind: "review",
      startAt: (day || today()) + "T09:00",
      endAt: (day || today()) + "T10:00",
      location: "",
    }),
  },
};
const reminderOptions = { 1: "1 ngày", 3: "3 ngày", 7: "7 ngày" };
const weekdays = {
  1: "Thứ Hai",
  2: "Thứ Ba",
  3: "Thứ Tư",
  4: "Thứ Năm",
  5: "Thứ Sáu",
  6: "Thứ Bảy",
  7: "Chủ Nhật",
};

export function RecordEditor({
  editor,
  onClose,
  onSaved,
  onSeriesSaved,
  term,
  terms,
  subjects,
  user,
}: RecordEditorProps) {
  const { type, item: initialItem, day } = editor;
  const [item, setItem] = useState(initialItem);
  const [baseVersion, setBaseVersion] = useState(item?.version);
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [repeatUntil, setRepeatUntil] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [weekly, setWeekly] = useState<{ template: object; until: string; dueDates: string[]; requestId: string } | null>(null);
  const [weeklyError, setWeeklyError] = useState('');
  const [creating, setCreating] = useState(false);
  const definition = definitions[type];
  const {
    control,
    register,
    handleSubmit,
    setError,
    clearErrors,
    reset,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<RecordForm>({
    resolver: zodResolver(recordFormSchema(type)),
    defaultValues: {
      ...emptyForm,
      ...definition.initial(term, subjects, user, day),
      ...item,
      ...(item && "due" in item ? { dueAt: item.due } : {}),
      ...(item && "startAt" in item
        ? { startAt: item.start, endAt: item.end }
        : {}),
      resourceUrl:
        item && "resourceUrl" in item ? (item.resourceUrl ?? "") : "",
    },
  });
  const mutation = useApiMutation<EditableRecord>();
  const weeklyMutation = useApiMutation<{ count: number }>();
  const input = (
    key: ScalarField,
    label: string,
    config: InputHTMLAttributes<HTMLInputElement> & { full?: boolean } = {},
  ) => {
    const { full, ...attrs } = config;
    return (
      <Field label={label} full={full} error={errors[key]?.message}>
        <Controller
          control={control}
          name={key}
          render={({ field }) => (
            <input
              {...field}
              {...attrs}
              aria-invalid={Boolean(errors[key])}
              onChange={(event) =>
                field.onChange(
                  attrs.type === "number"
                    ? event.target.valueAsNumber
                    : event.target.value,
                )
              }
            />
          )}
        />
      </Field>
    );
  };
  const select = (
    key: ScalarField,
    label: string,
    options: Record<string, string>,
    numeric = false,
    disabled = false,
  ) => (
    <Field label={label} error={errors[key]?.message}>
      <Controller
        name={key}
        control={control}
        render={({ field }) => (
          <Picker
            {...field}
            options={options}
            disabled={disabled}
            aria-invalid={Boolean(errors[key])}
            onChange={(event) =>
              field.onChange(
                numeric ? Number(event.target.value) : event.target.value,
              )
            }
            required
          />
        )}
      />
    </Field>
  );
  const textarea = (
    key: "description" | "note",
    label: string,
    maxLength: number,
  ) => (
    <Field label={label} full error={errors[key]?.message}>
      <textarea
        {...register(key)}
        maxLength={maxLength}
        aria-invalid={Boolean(errors[key])}
      />
    </Field>
  );
  const courseOptions = Object.fromEntries(
    subjects.map((course) => [course.id, `${course.code} · ${course.name}`]),
  );
  const termOptions = Object.fromEntries(
    terms.map((semester) => [semester.id, semester.name]),
  );
  const needsCourse =
    ["deadlines", "events"].includes(type) && !subjects.length;
  const needsTerm = type === "subjects" && !terms.length;
  const submit = handleSubmit(async (values) => {
    clearErrors("root");
    try {
      const payload = recordPayload(type, values);
      if (!item && type === 'deadlines' && repeat) {
        const checklist = checklistText.split(/\r?\n/).map(text => text.trim()).filter(Boolean).map(text => ({ text, done: false }));
        const template = { ...payload, checklist, progress: 0 };
        const { dueDates, requestId } = await api<{ dueDates: string[]; requestId: string }>('/deadlines/weekly/preview', {
          method: 'POST', data: { template, until: repeatUntil },
        });
        setWeeklyError('');
        setWeekly({ template, until: repeatUntil, dueDates, requestId });
        return;
      }
      const saved = await mutation.mutateAsync({
        path: "/" + type + (item ? "/" + item.id : ""),
        options: {
          method: item ? "PATCH" : "POST",
          data: payload,
          version: item ? baseVersion : undefined,
        },
      });
      onSaved(saved, type);
    } catch (err) {
      setConflict(err instanceof RequestError && err.code === 'RECORD_CONFLICT');
      serverErrors(err, setError);
    }
  });
  const reloadLatest = async () => {
    if (!item || !(await confirmDialog({ title: 'Tải bản mới?', body: 'Bản mới sẽ thay bản nháp hiện tại.', confirmLabel: 'Tải bản mới' }))) return;
    setReloading(true);
    try {
      const latest = await api<EditableRecord>(`/${type}/${item.id}`);
      reset({ ...getValues(), ...latest,
        ...('due' in latest ? { dueAt: latest.due } : {}),
        ...('startAt' in latest ? { startAt: latest.start, endAt: latest.end } : {}),
        resourceUrl: 'resourceUrl' in latest ? latest.resourceUrl ?? '' : '',
      });
      setItem(latest); setBaseVersion(latest.version); setConflict(false);
    } catch (error) { serverErrors(error, setError); }
    finally { setReloading(false); }
  };
  if (weekly) return (
    <Modal title="Xem trước loạt deadline" onClose={() => { if (!creating) setWeekly(null); }}>
      <p>Tạo {weekly.dueDates.length} deadline hằng tuần. Mỗi bài bắt đầu từ 0% và có checklist riêng.</p>
      <ol className="max-h-56 overflow-auto">
        {weekly.dueDates.map(due => <li key={due}>{formatDateTime(due)}</li>)}
      </ol>
      {weeklyError && <p role="alert" className="form-error">{weeklyError}</p>}
      <div className="modal-actions">
        <button className="secondary-btn" disabled={creating} onClick={() => setWeekly(null)}>Quay lại chỉnh sửa</button>
        <button className="primary-btn" disabled={creating} onClick={async () => {
          setCreating(true);
          setWeeklyError('');
          try {
            const result = await weeklyMutation.mutateAsync({ path: '/deadlines/weekly', options: { method: 'POST', data: weekly } });
            onSeriesSaved(result.count);
          } catch (error) {
            setWeeklyError(errorMessage(error));
          } finally { setCreating(false); }
        }}>{creating ? 'Đang tạo…' : `Tạo ${weekly.dueDates.length} deadline`}</button>
      </div>
    </Modal>
  );
  return (
    <Modal
      title={(item ? "Sửa " : "Thêm ") + definition.name}
      onClose={onClose}
    >
      {needsCourse || needsTerm ? (
        <p className="form-message">
          {needsCourse
            ? "Hãy tạo môn học trong học kỳ để tiếp tục."
            : "Hãy tạo một học kỳ để thêm môn học."}
        </p>
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="form-grid">
            {type === "semesters" && (
              <>
                {input("name", "Tên học kỳ", {
                  full: true,
                  required: true,
                  maxLength: 120,
                  autoFocus: true,
                })}
                {input("start", "Bắt đầu", { type: "date", required: true })}
                {input("end", "Kết thúc", { type: "date", required: true })}
                {select("state", "Trạng thái", labels.state)}
              </>
            )}
            {type === "subjects" && (
              <>
                {input("name", "Tên môn học", {
                  full: true,
                  required: true,
                  maxLength: 120,
                  autoFocus: true,
                })}
                {select(
                  "semesterId",
                  "Học kỳ",
                  termOptions,
                  true,
                  Boolean(item),
                )}
                {input("code", "Mã môn", { required: true, maxLength: 40 })}
                {input("lecturer", "Giảng viên", { maxLength: 120 })}
                {input("location", "Phòng học hoặc địa chỉ lớp", {
                  maxLength: 250,
                })}
                {input("color", "Màu môn học", {
                  type: "color",
                  required: true,
                })}
                {textarea("note", "Ghi chú", 2000)}
              </>
            )}
            {type === "deadlines" && (
              <>
                {input("title", "Tiêu đề", {
                  full: true,
                  required: true,
                  maxLength: 200,
                  autoFocus: true,
                })}
                {select("subjectId", "Môn học", courseOptions)}
                {select("type", "Loại công việc", labels.type)}
                {input("dueAt", "Hạn nộp (UTC+7)", {
                  type: "datetime-local",
                  required: true,
                })}
                {select("priority", "Mức ưu tiên", labels.priority)}
                {input("estimatedHours", "Số giờ dự kiến", {
                  type: "number",
                  min: 0.25,
                  max: 500,
                  step: 0.25,
                  required: true,
                })}
                {select("reminderDays", "Nhắc trước", reminderOptions, true)}
                {input("progress", "Tiến độ (%)", {
                  type: "number",
                  min: 0,
                  max: 100,
                  required: true,
                  disabled: Boolean(
                    repeat || (item && "checklist" in item && item.checklist.length),
                  ),
                })}
                {Boolean(
                  item && "checklist" in item && item.checklist.length,
                ) && (
                  <p className="full">
                    Tiến độ được tính tự động từ checklist. Hãy cập nhật các
                    bước trong chi tiết deadline.
                  </p>
                )}
                {input("resourceUrl", "Liên kết tài liệu", {
                  type: "url",
                  maxLength: 2048,
                })}
                {textarea("description", "Mô tả", 4000)}
                {!item && <>
                  <label className="full weekly-toggle">
                    <input type="checkbox" checked={repeat} onChange={event => setRepeat(event.target.checked)} />
                    Lặp hằng tuần
                  </label>
                  {repeat && <>
                    <label>
                      Lặp đến ngày
                      <input type="date" value={repeatUntil} onChange={event => setRepeatUntil(event.target.value)} />
                    </label>
                    <label className="full">
                      Checklist mẫu (mỗi bước một dòng)
                      <textarea value={checklistText} maxLength={9050} onChange={event => setChecklistText(event.target.value)} />
                    </label>
                  </>}
                </>}
              </>
            )}
            {type === "events" && (
              <>
                {input("title", "Tên sự kiện", {
                  full: true,
                  required: true,
                  maxLength: 170,
                  autoFocus: true,
                })}
                {select("subjectId", "Môn học", courseOptions)}
                {select("kind", "Loại sự kiện", labels.kind)}
                {input("startAt", "Bắt đầu (UTC+7)", {
                  type: "datetime-local",
                  required: true,
                })}
                {input("endAt", "Kết thúc (UTC+7)", {
                  type: "datetime-local",
                  required: true,
                })}
                {input("location", "Địa điểm", { full: true, maxLength: 250 })}
              </>
            )}
          </div>
          {type === "subjects" && (
            <ScheduleFields
              control={control}
              register={register}
              errors={errors}
            />
          )}
          {errors.root?.server?.message && (
            <p className="form-error" role="alert">
              {errors.root.server.message}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="secondary-btn" onClick={onClose}>
              Hủy
            </button>
            {conflict && <button type="button" className="secondary-btn" disabled={isSubmitting || reloading} onClick={reloadLatest}>Tải bản mới</button>}
            <button className="primary-btn" disabled={isSubmitting || reloading}>
              {isSubmitting ? "Đang xử lý…" : repeat ? "Xem trước loạt deadline" : "Lưu thay đổi"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function ScheduleFields({
  control,
  register,
  errors,
}: {
  control: Control<RecordForm>;
  register: UseFormRegister<RecordForm>;
  errors: FieldErrors<RecordForm>;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: "slots" });
  return (
    <fieldset className="schedule-fields">
      <legend>Lịch học lặp theo tuần</legend>
      {fields.map((slot, index) => (
        <div className="form-grid schedule-row" key={slot.id}>
          <Field label="Ngày" error={errors.slots?.[index]?.weekday?.message}>
            <Picker
              options={weekdays}
              {...register(`slots.${index}.weekday`, { valueAsNumber: true })}
            />
          </Field>
          <Field
            label="Hình thức"
            error={errors.slots?.[index]?.delivery?.message}
          >
            <Picker
              options={labels.delivery}
              {...register(`slots.${index}.delivery`)}
            />
          </Field>
          <Field label="Bắt đầu" error={errors.slots?.[index]?.start?.message}>
            <input type="time" required {...register(`slots.${index}.start`)} />
          </Field>
          <Field label="Kết thúc" error={errors.slots?.[index]?.end?.message}>
            <input type="time" required {...register(`slots.${index}.end`)} />
          </Field>
          <Field
            label="Địa điểm"
            error={errors.slots?.[index]?.location?.message}
          >
            <input {...register(`slots.${index}.location`)} maxLength={250} />
          </Field>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => remove(index)}
          >
            Xóa buổi
          </button>
        </div>
      ))}
      {errors.slots?.root?.message && (
        <p className="form-error" role="alert">
          {errors.slots.root.message}
        </p>
      )}
      <button
        type="button"
        className="secondary-btn"
        disabled={fields.length >= 20}
        onClick={() =>
          append({
            weekday: 1,
            start: "07:30",
            end: "09:30",
            delivery: "campus",
            location: "",
          })
        }
      >
        <Icon name="plus" size={16} /> Thêm buổi học
      </button>
    </fieldset>
  );
}

export function ProfileEditor({
  user,
  onClose,
  onSaved,
  password = false,
  verifiedEmailChanges = false,
}: {
  user: Profile;
  onClose: () => void;
  onSaved: (user: Profile) => void;
  password?: boolean;
  verifiedEmailChanges?: boolean;
}) {
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema(password)),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      name: user.name,
      email: user.email,
      program: user.program,
    },
  });
  const mutation = useApiMutation<Profile>();
  const fields: [keyof ProfileForm, string, HTMLInputTypeAttribute][] = password
    ? [
        ["currentPassword", "Mật khẩu hiện tại", "password"],
        ["newPassword", "Mật khẩu mới", "password"],
      ]
    : [
        ["name", "Họ và tên", "text"],
        ["email", "Email", "email"],
        ["program", "Ngành học", "text"],
      ];
  const submit = handleSubmit(async (form) => {
    clearErrors("root");
    const data = password
      ? { currentPassword: form.currentPassword, newPassword: form.newPassword }
      : { name: form.name, email: form.email, program: form.program };
    try {
      onSaved(
        await mutation.mutateAsync({
          path: "/users/me" + (password ? "/password" : ""),
          options: { method: password ? "PUT" : "PATCH", data },
        }),
      );
    } catch (err) {
      serverErrors(err, setError);
    }
  });
  return (
    <Modal
      title={password ? "Đổi mật khẩu" : "Chỉnh sửa hồ sơ"}
      onClose={onClose}
    >
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          {fields.map(([key, label, type], index) => (
            <Field key={key} label={label} full error={errors[key]?.message}>
              <input
                type={type}
                {...register(key)}
                aria-invalid={Boolean(errors[key])}
                required={key !== "program"}
                readOnly={key === 'email' && verifiedEmailChanges}
                autoFocus={index === 0}
                minLength={key === "newPassword" ? 8 : undefined}
                autoComplete={
                  key === "currentPassword"
                    ? "current-password"
                    : key === "newPassword"
                      ? "new-password"
                      : undefined
                }
              />
              {key === 'email' && verifiedEmailChanges && <small>Đổi địa chỉ bằng mục Đổi email trong hồ sơ.</small>}
            </Field>
          ))}
        </div>
        {errors.root?.server?.message && (
          <p className="form-error" role="alert">
            {errors.root.server.message}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary-btn" onClick={onClose}>
            Hủy
          </button>
          <button className="primary-btn" disabled={isSubmitting}>
            Lưu thay đổi
          </button>
        </div>
      </form>
    </Modal>
  );
}
