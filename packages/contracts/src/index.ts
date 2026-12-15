/** Public API errors preserve message and may include Zod field errors. */
export interface ApiErrorBody {
  message: string;
  code?: string;
  fieldErrors?: Record<string, string[]>;
}

// Public DTOs; request schemas are exported from schemas.ts below.
export type Theme = 'light' | 'dark';
export type ReminderDays = 1 | 3 | 7;
export type SemesterState = 'current' | 'upcoming' | 'archived';
export type DeadlineStatus = 'pending' | 'in_progress' | 'completed' | 'overdue';
export type WritableStatus = Exclude<DeadlineStatus, 'overdue'>;
export type DeadlineType = 'assignment' | 'project' | 'quiz' | 'exam' | 'presentation';
export type Priority = 'low' | 'medium' | 'high';
export type Delivery = 'campus' | 'online' | 'hybrid';
export type EventKind = 'exam' | 'review' | 'consultation' | 'workshop';

export interface Profile {
  id: number;
  name: string;
  email: string;
  program: string;
  theme: Theme;
  reminderDays: ReminderDays;
  notificationsEnabled: boolean;
}
export type ProfilePatch = Partial<Omit<Profile, 'id'>>;
export interface AuthMethods { password: boolean; google: boolean }
export type GoogleSignInConfig = { enabled: false } | { enabled: true; clientId: string; nonce: string };

export interface Semester {
  version: number;
  id: number;
  name: string;
  start: string;
  end: string;
  state: SemesterState;
  subjectCount: number;
  deadlineCount: number;
  completedCount: number;
}

export interface ClassSlot {
  weekday: number;
  start: string;
  end: string;
  delivery: Delivery;
  location: string;
}

export interface Subject {
  version: number;
  id: string;
  semesterId: number;
  name: string;
  code: string;
  lecturer: string;
  location: string;
  color: string;
  note: string;
  slots: ClassSlot[];
}

export interface ChecklistItem { text: string; done: boolean }

export interface Deadline {
  version: number;
  id: number;
  semesterId: number;
  subjectId: string;
  title: string;
  description: string;
  type: DeadlineType;
  dueAt: string;
  due: string;
  priority: Priority;
  progress: number;
  estimatedHours: number;
  reminderDays: ReminderDays;
  resourceUrl: string | null;
  completedAt: string | null;
  status: DeadlineStatus;
  onTime: boolean | null;
  subjectName: string;
  subjectCode: string;
  color: string;
  score: number;
}
export interface DeadlineDetail extends Deadline { checklist: ChecklistItem[] }

export interface CalendarEvent {
  version: number;
  id: number;
  semesterId: number;
  subjectId: string;
  title: string;
  kind: EventKind;
  location: string;
  startAt: string;
  endAt: string;
  start: string;
  end: string;
  subjectName: string;
  color: string;
}
export type ClassExceptionChange =
  | { action: 'cancel' }
  | { action: 'move' | 'makeup'; date: string; start: string; end: string; location: string };
export interface CalendarClass {
  id: string;
  category: 'class';
  title: string;
  subjectId: string;
  color: string;
  start: string;
  end: string;
  delivery: Delivery;
  location: string;
  subjectVersion: number;
  originalDate: string;
  slotStart: string;
  exception?: ClassExceptionChange;
}
export type CalendarItem = (Deadline & { category: 'deadline'; start: string; end?: never })
  | (CalendarEvent & { category: 'event' }) | CalendarClass;

export interface Statistics {
  total: number;
  counts: Record<DeadlineStatus, number>;
  onTime: number;
  late: number;
  dueToday: number;
  dueInSevenDays: number;
  recommendations: Deadline[];
  upcoming: Deadline[];
  subjects: { id: string; name: string; code: string; color: string; total: number; completed: number }[];
  streak: number;
  weeks: { start: string; end: string; total: number; completed: number }[];
  /** Longest run of consecutive completion days inside activityRange, up to today. */
  longestStreak: number;
  /** The days the report covers; activity is padded to whole Monday–Sunday weeks around it. */
  activityRange: { start: string; end: string };
  activity: { day: string; count: number }[];
}

export interface Notification {
  id: number;
  title: string;
  subject: string;
  due: string;
  dueAt: string;
  level: 'overdue' | 'urgent' | 'soon';
  read: boolean;
}
export interface Notifications { unread: number; items: Notification[] }
export type ImportSource = 'demo' | 'browser';
export interface LegacySnapshot {
  deadlines: Record<string, unknown>[];
  subjects: Record<string, unknown>[];
}

export * from './schemas.js';

export interface TrashEntry {
  id: string;
  kind: 'semesters' | 'subjects' | 'deadlines' | 'events';
  title: string;
  deletedAt: string;
  counts: { subjects: number; classSlots: number; deadlines: number; events: number };
}
export interface TrashPreview {
  planHash: string;
  details: string[];
}
export interface EmailSettings {
  enabled: boolean;
  verified: boolean;
}
export * from './snapshot.js';
