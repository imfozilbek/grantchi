import { HttpError, nowIso, readJson, type Env } from "./http.js";

const MAX_CHECKS = 40;

interface SourceCheck {
  id: string;
  name: string;
  url: string;
  ok: boolean;
  items?: number;
  error?: string;
}

function validCheck(c: unknown): c is SourceCheck {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  return (
    typeof x.id === "string" && /^[a-z0-9_-]{1,60}$/.test(x.id) &&
    typeof x.name === "string" && x.name.length > 0 && x.name.length <= 120 &&
    typeof x.url === "string" && /^https?:\/\//.test(x.url) && x.url.length <= 500 &&
    typeof x.ok === "boolean" &&
    (x.items === undefined || (Number.isInteger(x.items) && (x.items as number) >= 0)) &&
    (x.error === undefined || typeof x.error === "string")
  );
}

/** POST /api/internal/source-health { checks: [{ id, name, url, ok, items?, error? }] } — one collector run's result per source. */
export async function saveSourceHealth(request: Request, env: Env) {
  const body = await readJson<{ checks?: unknown }>(request, 60_000);
  const checks = body.checks;
  if (!Array.isArray(checks) || checks.length === 0 || checks.length > MAX_CHECKS) throw new HttpError(400, `checks must have 1–${MAX_CHECKS} items`);
  if (!checks.every(validCheck)) throw new HttpError(400, "invalid check");
  const now = nowIso();
  const ok = env.DB.prepare(
    `INSERT INTO source_health (source_id, name, url, last_ok_at, last_items, failures, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?4)
     ON CONFLICT (source_id) DO UPDATE SET name = ?2, url = ?3, last_ok_at = ?4, last_items = ?5, failures = 0, checked_at = ?4`,
  );
  const failed = env.DB.prepare(
    `INSERT INTO source_health (source_id, name, url, last_error, last_error_at, failures, checked_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?5)
     ON CONFLICT (source_id) DO UPDATE SET name = ?2, url = ?3, last_error = ?4, last_error_at = ?5, failures = failures + 1, checked_at = ?5`,
  );
  await env.DB.batch(
    checks.map((c) => (c.ok ? ok.bind(c.id, c.name, c.url, now, c.items ?? 0) : failed.bind(c.id, c.name, c.url, (c.error ?? "unknown error").slice(0, 300), now))),
  );
  return { saved: checks.length };
}

/** GET /api/admin/sources — failing sources first. The table holds one row per source (under 100). */
export async function listSourceHealth(env: Env) {
  const rows = (
    await env.DB.prepare(
      "SELECT source_id, name, url, last_ok_at, last_items, last_error, last_error_at, failures, checked_at FROM source_health ORDER BY failures DESC, source_id LIMIT 200",
    ).all<{
      source_id: string;
      name: string;
      url: string;
      last_ok_at: string | null;
      last_items: number | null;
      last_error: string | null;
      last_error_at: string | null;
      failures: number;
      checked_at: string;
    }>()
  ).results;
  return {
    items: rows.map((r) => ({
      id: r.source_id,
      name: r.name,
      url: r.url,
      lastOkAt: r.last_ok_at,
      lastItems: r.last_items,
      lastError: r.last_error,
      lastErrorAt: r.last_error_at,
      failures: r.failures,
      checkedAt: r.checked_at,
    })),
  };
}
