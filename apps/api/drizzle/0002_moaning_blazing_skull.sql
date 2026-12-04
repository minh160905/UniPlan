ALTER TABLE "calendar_events" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "deadlines" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "semesters" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
CREATE FUNCTION uniplan_increment_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER semester_version BEFORE UPDATE ON semesters FOR EACH ROW EXECUTE FUNCTION uniplan_increment_version();
--> statement-breakpoint
CREATE TRIGGER subject_version BEFORE UPDATE ON subjects FOR EACH ROW EXECUTE FUNCTION uniplan_increment_version();
--> statement-breakpoint
CREATE TRIGGER deadline_version BEFORE UPDATE ON deadlines FOR EACH ROW EXECUTE FUNCTION uniplan_increment_version();
--> statement-breakpoint
CREATE TRIGGER event_version BEFORE UPDATE ON calendar_events FOR EACH ROW EXECUTE FUNCTION uniplan_increment_version();
--> statement-breakpoint
CREATE OR REPLACE VIEW deadline_overview AS SELECT
  d.id,d.student_id,d.semester_id,d.subject_id,d.title,d.description,d.type,d.due_at,d.priority,d.progress,d.estimated_hours,d.reminder_days,d.resource_url,d.completed_at,
  CASE WHEN completed_at IS NOT NULL THEN 'completed' WHEN due_at < statement_timestamp() THEN 'overdue' WHEN progress>0 THEN 'in_progress' ELSE 'pending' END AS status,
  CASE WHEN completed_at IS NULL THEN NULL ELSE completed_at<=due_at END AS on_time,
  d.version FROM deadlines d;
