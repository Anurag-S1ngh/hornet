CREATE TABLE "evaluator_kinds" (
	"id" text PRIMARY KEY,
	"label" text NOT NULL,
	"config_schema" jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
INSERT INTO "evaluator_kinds" ("id", "label", "config_schema") VALUES
	('exact_match', 'Exact match', '{"type":"object","properties":{"caseSensitive":{"type":"boolean"},"trim":{"type":"boolean"}},"additionalProperties":true}'::jsonb),
	('contains', 'Contains', '{"type":"object","properties":{"value":{"type":"string"},"caseSensitive":{"type":"boolean"}},"additionalProperties":true}'::jsonb),
	('keywords', 'Keywords', '{"type":"object","required":["values"],"properties":{"values":{"type":"array","items":{"type":"string"},"minItems":1},"caseSensitive":{"type":"boolean"}},"additionalProperties":true}'::jsonb),
	('json_schema', 'JSON Schema', '{"type":"object","required":["schema"],"properties":{"schema":{"type":"object"}},"additionalProperties":true}'::jsonb),
	('llm_judge', 'LLM judge', '{"type":"object","required":["prompt"],"properties":{"prompt":{"type":"string"},"model":{"type":"string"},"timeoutMs":{"type":"number"},"scale":{"enum":["0-1","0-100"]}},"additionalProperties":true}'::jsonb),
	('custom_http', 'Custom HTTP', '{"type":"object","required":["endpoint"],"properties":{"endpoint":{"type":"string"},"headers":{"type":"object"},"authEnv":{"type":"string"},"timeoutMs":{"type":"number"}},"additionalProperties":true}'::jsonb)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "evaluator_versions" ALTER COLUMN "kind" SET DATA TYPE text USING "kind"::text;--> statement-breakpoint
ALTER TABLE "evaluator_versions" ADD CONSTRAINT "evaluator_versions_kind_evaluator_kinds_id_fkey" FOREIGN KEY ("kind") REFERENCES "evaluator_kinds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;--> statement-breakpoint
DROP TYPE "evaluator_kind";