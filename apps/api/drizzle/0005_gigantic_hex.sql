CREATE TABLE "deadline_weekly_requests" (
	"student_id" integer NOT NULL,
	"request_id" text NOT NULL,
	"fingerprint" text NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "deadline_weekly_requests_student_id_request_id_pk" PRIMARY KEY("student_id","request_id")
);
--> statement-breakpoint
ALTER TABLE "deadline_weekly_requests" ADD CONSTRAINT "deadline_weekly_requests_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;