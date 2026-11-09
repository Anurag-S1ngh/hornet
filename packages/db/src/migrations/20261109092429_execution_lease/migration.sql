ALTER TABLE "evaluation_tasks" ADD COLUMN "claimed_by" text;--> statement-breakpoint
ALTER TABLE "evaluation_tasks" ADD COLUMN "next_run_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "evaluation_tasks" ADD COLUMN "lease_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "evaluation_tasks" ADD COLUMN "deadline_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "evaluation_tasks_claim_idx" ON "evaluation_tasks" ("status","next_run_at") WHERE "status" = 'pending';--> statement-breakpoint
CREATE INDEX "evaluation_tasks_lease_idx" ON "evaluation_tasks" ("lease_expires_at") WHERE "status" in ('running', 'evaluating');