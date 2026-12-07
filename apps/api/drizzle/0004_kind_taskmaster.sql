CREATE TABLE "class_exceptions" (
	"subject_id" text NOT NULL,
	"weekday" integer NOT NULL,
	"slot_start" time NOT NULL,
	"original_date" date NOT NULL,
	"change" jsonb NOT NULL,
	CONSTRAINT "class_exceptions_subject_id_weekday_slot_start_original_date_pk" PRIMARY KEY("subject_id","weekday","slot_start","original_date")
);
--> statement-breakpoint
ALTER TABLE "class_exceptions" ADD CONSTRAINT "class_exceptions_subject_id_weekday_slot_start_class_slots_subject_id_weekday_starts_at_fk" FOREIGN KEY ("subject_id","weekday","slot_start") REFERENCES "public"."class_slots"("subject_id","weekday","starts_at") ON DELETE cascade ON UPDATE no action;