UPDATE "evaluator_kinds"
SET "config_schema" = jsonb_set(
  "config_schema",
  '{properties,values}',
  '{"type":"array","minItems":1,"items":{"type":"string"}}'::jsonb
)
WHERE "id" = 'keywords';
