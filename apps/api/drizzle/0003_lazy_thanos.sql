CREATE TABLE "snapshot_imports" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"snapshot_hash" text NOT NULL,
	"exported_at" timestamp with time zone NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	"counts" jsonb NOT NULL,
	CONSTRAINT "snapshot_import_once" UNIQUE("student_id","snapshot_hash")
);
--> statement-breakpoint
CREATE TABLE "snapshot_previews" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"student_id" integer NOT NULL,
	"snapshot_hash" text NOT NULL,
	"plan_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "snapshot_imports" ADD CONSTRAINT "snapshot_imports_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "snapshot_previews" ADD CONSTRAINT "snapshot_previews_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "snapshot_previews_expiry" ON "snapshot_previews" USING btree ("expires_at");