/**
 * Only variables in this namespace may be forwarded by custom_http evaluators. Evaluator configs
 * are written by project admins (and reachable via API keys), so an unrestricted name would let
 * them send any server secret (JWT_SECRET, DATABASE_URL, ...) to a URL they control.
 */
export const EVAL_SECRET_PREFIX = "HORNET_EVAL_SECRET_";

export function isAllowedAuthEnv(name: string) {
  return name.startsWith(EVAL_SECRET_PREFIX) && name.length > EVAL_SECRET_PREFIX.length;
}
