CREATE TABLE "user_vocab_target_reads" (
	"user_id" text NOT NULL,
	"target_id" uuid NOT NULL,
	"times_read" integer DEFAULT 0 NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_vocab_target_reads_user_id_target_id_pk" PRIMARY KEY("user_id","target_id")
);
--> statement-breakpoint
ALTER TABLE "read_entries" ADD COLUMN "topic" jsonb;--> statement-breakpoint
ALTER TABLE "user_vocab_target_reads" ADD CONSTRAINT "user_vocab_target_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_vocab_target_reads" ADD CONSTRAINT "user_vocab_target_reads_target_id_vocab_target_id_fk" FOREIGN KEY ("target_id") REFERENCES "public"."vocab_target"("id") ON DELETE cascade ON UPDATE no action;