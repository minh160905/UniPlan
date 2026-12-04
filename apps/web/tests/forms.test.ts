import assert from "node:assert/strict";
import { test } from "vitest";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  authFormSchema,
  profileFormSchema,
  recordFormSchema,
  recordSchemas,
  recordPayload,
  checklistFormSchema,
} from "../src/lib/forms.ts";
import type { RecordForm } from "../src/lib/forms.ts";

const fixture: RecordForm = {
  name: "Học kỳ thử",
  start: "2026-12-01",
  end: "2027-05-01",
  state: "current",
  semesterId: 1,
  code: "WEB",
  lecturer: "",
  location: "",
  color: "#6366f1",
  note: "",
  slots: [],
  subjectId: "subject-example",
  title: "Bài tập thử",
  type: "project",
  dueAt: "2026-12-31T23:59",
  priority: "high",
  progress: 50,
  estimatedHours: 2.5,
  reminderDays: 3,
  description: "",
  resourceUrl: "",
  kind: "review",
  startAt: "2026-12-03T09:00",
  endAt: "2026-12-03T10:00",
};
test("RHF resolver blocks invalid semester dates and focuses errors on the fields without dropping drafts", async () => {
  const resolve = zodResolver(recordFormSchema("semesters"));
  const draft = { ...fixture, name: "  ", end: "2026-02-30" };
  const result = await resolve(
    draft,
    {},
    { fields: {}, shouldUseNativeValidation: false },
  );
  assert.ok(result.errors.name);
  assert.ok(result.errors.end);
  assert.equal(draft.name, "  ");
  assert.equal(
    recordFormSchema("semesters").safeParse({ ...fixture, end: "2026-11-01" })
      .success,
    false,
  );
  assert.equal(recordFormSchema("semesters").safeParse(fixture).success, true);
});
test("subject forms reject overlapping or reversed weekly slots and keep numeric values in requests", () => {
  const slot = {
    weekday: 1,
    start: "07:30",
    end: "09:30",
    delivery: "campus" as const,
    location: "",
  };
  assert.equal(
    recordFormSchema("subjects").safeParse({
      ...fixture,
      slots: [slot, { ...slot, start: "09:00", end: "11:00" }],
    }).success,
    false,
  );
  assert.equal(
    recordFormSchema("subjects").safeParse({
      ...fixture,
      slots: [{ ...slot, end: "07:00" }],
    }).success,
    false,
  );
  const draft = {
    ...fixture,
    slots: [slot, { ...slot, start: "09:30", end: "11:00" }],
  };
  assert.equal(recordFormSchema("subjects").safeParse(draft).success, true);
  assert.equal(recordPayload("subjects", draft).semesterId, 1);
  assert.equal("password" in recordPayload("subjects", draft), false);
});
test("deadline and event forms reject invalid numbers, resource links and reversed times", () => {
  assert.equal(recordFormSchema("deadlines").safeParse(fixture).success, true);
  assert.equal(
    recordFormSchema("deadlines").safeParse({ ...fixture, estimatedHours: NaN })
      .success,
    false,
  );
  assert.equal(
    recordFormSchema("deadlines").safeParse({ ...fixture, estimatedHours: 0 })
      .success,
    false,
  );
  assert.equal(
    recordFormSchema("deadlines").safeParse({
      ...fixture,
      resourceUrl: "javascript:alert(1)",
    }).success,
    false,
  );
  assert.equal(
    recordFormSchema("events").safeParse({ ...fixture, endAt: fixture.startAt })
      .success,
    false,
  );
  assert.equal(recordFormSchema("events").safeParse(fixture).success, true);
  assert.deepEqual(Object.keys(recordPayload("events", fixture)), [
    "subjectId",
    "title",
    "kind",
    "startAt",
    "endAt",
    "location",
  ]);
});
test("auth/profile contracts enforce registration passwords and profile fields while allowing old login passwords", () => {
  const account = {
    name: "Người thử",
    program: "",
    email: "test@example.test",
    password: "short",
    remember: false,
  };
  assert.equal(authFormSchema(false).safeParse(account).success, true);
  assert.equal(authFormSchema(true).safeParse(account).success, false);
  assert.equal(
    authFormSchema(true).safeParse({
      ...account,
      password: "long-enough-password",
    }).success,
    true,
  );
  assert.equal(
    profileFormSchema(false).safeParse({
      name: "",
      email: account.email,
      program: "",
      currentPassword: "",
      newPassword: "",
    }).success,
    false,
  );
  assert.equal(
    profileFormSchema(true).safeParse({
      name: "",
      email: "",
      program: "",
      currentPassword: "old",
      newPassword: "new-password",
    }).success,
    true,
  );
});
test("checklist validation rejects empty steps and accepts removing the final step", () => {
  assert.equal(
    checklistFormSchema.safeParse({ checklist: [{ text: "  ", done: false }] })
      .success,
    false,
  );
  assert.equal(checklistFormSchema.safeParse({ checklist: [] }).success, true);
  assert.deepEqual(
    checklistFormSchema.parse({
      checklist: [{ text: "  Bước tiếng Việt  ", done: true }],
    }).checklist,
    [{ text: "Bước tiếng Việt", done: true }],
  );
});
