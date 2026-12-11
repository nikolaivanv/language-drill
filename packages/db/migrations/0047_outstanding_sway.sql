ALTER TABLE "vocab_target" ADD COLUMN "variants" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "vocab_target" ADD COLUMN "avoid" text[] DEFAULT '{}' NOT NULL;