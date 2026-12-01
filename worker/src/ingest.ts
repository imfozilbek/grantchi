import { HttpError, type Env, nowIso, readJson } from "./http.js";

/** Most drafts per call: each is one D1 statement, and a call may run at most 50. */
export const MAX_BATCH = 40;

interface IncomingDraft {
  fingerprint: string;
  sourceId: string;
  sourceUrl: string;
  sourcePublishedAt: string | null;
  collectedAt: string;
  provider: string;
  model: string;
  needsCheck: string[];
  card: Record<string, unknown> & { title_uz: string; type: string; deadline: string | null };
}

const isStr = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Shape check of what the collector sends. Content itself is checked by a moderator. */
export function validDraft(d: unknown): d is IncomingDraft {
  if (!d || typeof d !== "object") return false;
  const x = d as Record<string, unknown>;
  const card = x.card as Record<string, unknown> | undefined;
  return (
    isStr(x.fingerprint, 64) &&
    isStr(x.sourceId, 100) &&
    isStr(x.sourceUrl) &&
    (x.sourcePublishedAt === null || isStr(x.sourcePublishedAt, 40)) &&
    isStr(x.collectedAt, 40) &&
    isStr(x.provider, 100) &&
    isStr(x.model, 200) &&
    Array.isArray(x.needsCheck) &&
    x.needsCheck.every((r) => isStr(r, 50)) &&
    !!card &&
    typeof card === "object" &&
    isStr(card.title_uz, 500) &&
    isStr(card.type, 50) &&
    (card.deadline === null || isDate(card.deadline)) &&
    JSON.stringify(card).length <= 50_000
  );
}

/**
 * Key of an opportunity's official page, so the same programme reported by several sources
 * is stored once. Site home pages are too broad to identify one programme and give no key.
 */
export function officialKey(url: unknown): string | null {
  if (typeof url !== "string") return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    if (!path || path === "/index.html" || path === "/en" || path === "/uz") return null;
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path}`;
  } catch {
    return null;
  }
}

/** POST /api/internal/drafts: stores new drafts, skipping ones already known by source or by official page. */
export async function ingestDrafts(request: Request, env: Env): Promise<{ received: number; inserted: number; duplicates: number }> {
  const body = await readJson<{ drafts?: unknown[] }>(request);
  const drafts = body.drafts;
  if (!Array.isArray(drafts) || drafts.length === 0) throw new HttpError(400, "drafts must be a non-empty array");
  if (drafts.length > MAX_BATCH) throw new HttpError(413, `at most ${MAX_BATCH} drafts per request`);
  const bad = drafts.findIndex((d) => !validDraft(d));
  if (bad >= 0) throw new HttpError(400, `invalid draft at index ${bad}`);

  // Drop drafts whose official page is already a live draft or card, or repeats within this batch.
  const keyed = (drafts as IncomingDraft[]).map((d) => ({ d, key: officialKey(d.card.official_url) }));
  const keys = [...new Set(keyed.map((x) => x.key).filter((k): k is string => !!k))];
  const known = new Set<string>();
  if (keys.length) {
    const rows = await env.DB.prepare(
      `SELECT official_key FROM opportunities WHERE official_key IN (${keys.map(() => "?").join(", ")}) AND status IN ('draft', 'approved')`,
    )
      .bind(...keys)
      .all<{ official_key: string }>();
    for (const r of rows.results) known.add(r.official_key);
  }
  const fresh: { d: IncomingDraft; key: string | null }[] = [];
  for (const x of keyed) {
    if (x.key && known.has(x.key)) continue;
    if (x.key) known.add(x.key);
    fresh.push(x);
  }
  const duplicates = drafts.length - fresh.length;
  if (!fresh.length) return { received: drafts.length, inserted: 0, duplicates };

  const now = nowIso();
  const stmt = env.DB.prepare(
    `INSERT INTO opportunities
       (fingerprint, status, source_id, source_url, source_published_at, collected_at, provider, model, needs_check, title_uz, type, deadline, card, official_key, updated_at)
     VALUES (?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (fingerprint) DO NOTHING`,
  );
  const results = await env.DB.batch(
    fresh.map(({ d, key }) =>
      stmt.bind(
        d.fingerprint,
        d.sourceId,
        d.sourceUrl,
        d.sourcePublishedAt,
        d.collectedAt,
        d.provider,
        d.model,
        JSON.stringify(d.needsCheck),
        d.card.title_uz,
        d.card.type,
        d.card.deadline,
        JSON.stringify(d.card),
        key,
        now,
      ),
    ),
  );
  const inserted = results.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
  return { received: drafts.length, inserted, duplicates };
}

interface UsageReport {
  day?: unknown;
  usage?: Record<string, { requests?: unknown; failures?: unknown; rateLimited?: unknown }>;
}

const count = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) < 1_000_000 ? (v as number) : 0);

/** POST /api/internal/ai-usage: adds one run's usage to the (provider, day) rows. */
export async function ingestUsage(request: Request, env: Env): Promise<{ providers: number }> {
  const body = await readJson<UsageReport>(request, 20_000);
  if (!isDate(body.day)) throw new HttpError(400, "day must be YYYY-MM-DD");
  const entries = Object.entries(body.usage ?? {}).filter(([p]) => /^[a-z0-9_-]{1,40}$/.test(p));
  if (entries.length === 0) return { providers: 0 };
  if (entries.length > 20) throw new HttpError(413, "too many providers");
  const stmt = env.DB.prepare(
    `INSERT INTO ai_quota (provider, day, requests, failures, rate_limited) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (provider, day) DO UPDATE SET
       requests = requests + excluded.requests,
       failures = failures + excluded.failures,
       rate_limited = rate_limited + excluded.rate_limited`,
  );
  await env.DB.batch(entries.map(([p, u]) => stmt.bind(p, body.day, count(u.requests), count(u.failures), count(u.rateLimited))));
  return { providers: entries.length };
}

/** Bearer secret shared with the collector. Compared in constant time. */
export async function checkIngestSecret(request: Request, env: Env): Promise<void> {
  const expected = env.INGEST_SECRET;
  const given = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!expected) throw new HttpError(503, "ingest is not configured");
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(given)), crypto.subtle.digest("SHA-256", enc.encode(expected))]);
  if (!crypto.subtle.timingSafeEqual(a, b)) throw new HttpError(401, "unauthorized");
}

/** GET /api/internal/approved?after=<id>&limit=100 — approved cards' official links, for the weekly link check. */
export async function listApproved(url: URL, env: Env) {
  const after = Number(url.searchParams.get("after") ?? 0) || 0;
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 100) || 100, 1), 200);
  const rows = (
    await env.DB.prepare("SELECT id, card FROM opportunities WHERE status = 'approved' AND id > ? ORDER BY id LIMIT ?")
      .bind(after, limit)
      .all<{ id: number; card: string }>()
  ).results;
  return {
    items: rows.map((r) => ({ id: r.id, officialUrl: (JSON.parse(r.card) as { official_url?: string | null }).official_url ?? null })),
    next: rows.length === limit ? rows.at(-1)!.id : null,
  };
}

/** POST /api/internal/link-checks { results: [{ id, status: "ok" | "broken" | "unknown" }] } */
export async function saveLinkChecks(request: Request, env: Env) {
  const body = await readJson<{ results?: unknown }>(request, 50_000);
  const results = body.results;
  if (!Array.isArray(results) || results.length === 0 || results.length > MAX_BATCH) throw new HttpError(400, `results must have 1–${MAX_BATCH} items`);
  const ok = results.every(
    (r) => r && typeof r === "object" && Number.isSafeInteger((r as { id: unknown }).id) && ["ok", "broken", "unknown"].includes((r as { status: unknown }).status as string),
  );
  if (!ok) throw new HttpError(400, "invalid result");
  const now = nowIso();
  const stmt = env.DB.prepare("UPDATE opportunities SET link_status = ?, link_checked_at = ? WHERE id = ?");
  await env.DB.batch((results as { id: number; status: string }[]).map((r) => stmt.bind(r.status, now, r.id)));
  return { saved: results.length };
}
