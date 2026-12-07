import type { CSSProperties } from "react";
import type {
  CalendarEvent,
  DeadlineDetail,
  Profile,
  Semester,
  Subject,
  WritableStatus,
} from "@uniplan/contracts";

export type RecordId = string | number;
export type RecordType = "semesters" | "subjects" | "deadlines" | "events";
export type EditableRecord =
  | Semester
  | Subject
  | DeadlineDetail
  | CalendarEvent;
export interface EditorState {
  type: RecordType;
  item?: EditableRecord | null;
  day?: string;
}
export type AddRecord = (
  type: RecordType,
  item?: EditableRecord | null,
  day?: string,
) => void;
export type DeleteRecord = (
  type: RecordType,
  item: { id: RecordId; version: number },
  prompt: string,
) => Promise<boolean>;
export type ChangeStatus = (
  id: RecordId,
  status: WritableStatus,
  version: number,
) => Promise<unknown>;
export type Changed = (message?: string) => void;
export interface ApiOptions {
  method?: string;
  data?: unknown;
  signal?: AbortSignal;
  version?: number;
}
export type MutationResult<T> =
  | { ok: true; result: T }
  | { ok: false; result?: undefined };
export type Mutate = <T = void>(
  path: string,
  options?: ApiOptions,
  message?: string,
) => Promise<MutationResult<T>>;
export interface PageContext {
  term?: Semester;
}
export interface RecordEditorProps {
  editor: EditorState;
  term?: Semester;
  terms: Semester[];
  subjects: Subject[];
  user: Profile;
  onClose: () => void;
  onSaved: (item: EditableRecord, type: RecordType) => void;
  onSeriesSaved: (count: number) => void;
}
export type CSSVariables = CSSProperties & {
  [key: `--${string}`]: string | number;
};
