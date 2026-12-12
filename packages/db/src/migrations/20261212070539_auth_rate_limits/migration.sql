CREATE TABLE "auth_rate_limits" (
	"key" text,
	"window_start" timestamp with time zone,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "auth_rate_limits_pkey" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE INDEX "auth_rate_limits_window_start_idx" ON "auth_rate_limits" ("window_start");