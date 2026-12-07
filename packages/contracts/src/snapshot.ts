import { z } from 'zod';
import { semesterSchema, subjectSchema, deadlineSchema, eventSchema, classExceptionChangeSchema } from './schemas.js';

export const SNAPSHOT_MAX_BYTES = 5 * 1024 * 1024;
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
// Derived DTO fields (counts, status, score, record version...) are deliberately stripped.
export const snapshotSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string().max(40),
  profile: z.unknown().optional(), // Informational only, never applied to the current account.
  semesters: z.array(semesterSchema.required().extend({ id })).max(100),
  subjects: z.array(subjectSchema.required().extend({ id: z.string().min(1).max(120) })).max(200),
  deadlines: z.array(deadlineSchema.required().extend({
    id, semesterId: id,
    completedAt: z.string().max(40).nullable(),
    checklist: z.array(z.object({ text: z.string().max(180), done: z.boolean() })).max(50),
  })).max(2000),
  events: z.array(eventSchema.required().extend({ id, semesterId: id })).max(2000),
  classExceptions: z.array(z.object({
    subjectId: z.string().min(1).max(120),
    originalDate: z.string().length(10),
    slotStart: z.string().length(5),
    change: classExceptionChangeSchema,
  })).max(2000).optional(),
}).strict();
export const snapshotPreviewSchema = z.object({ snapshot: snapshotSchema });
export const snapshotRestoreSchema = snapshotPreviewSchema.extend({ previewToken: z.string().regex(/^[a-f0-9]{64}$/) });
export type Snapshot = z.infer<typeof snapshotSchema>;
export interface SnapshotCounts { semesters: number; subjects: number; classSlots: number; deadlines: number; checklistItems: number; events: number }
export interface SnapshotSemesterPlan { sourceId: number; sourceName: string; name: string; state: 'current' | 'upcoming' | 'archived' }
export interface SnapshotPreview { previewToken: string; expiresAt: string; exportedAt: string; counts: SnapshotCounts; semesters: SnapshotSemesterPlan[]; warnings: string[] }
export interface SnapshotReceipt { id: string; importedAt: string; exportedAt: string; counts: SnapshotCounts }
