import { HttpError, type Env, nowIso, readJson } from "./http.js";
import { premiumPrice } from "./premium.js";
import { verifyInitData, type TelegramUser } from "./telegram.js";

/** Free users see newly approved opportunities this much later. */
export const FREE_DELAY_DAYS = 7;
/** Saved opportunities (with reminders) a free user may keep. */
export const FREE_SAVED_LIMIT = 3;
/** Days before a deadline when reminders go out. */
export const REMINDER_DAYS = [30, 7, 1] as const;
/** Catalog snapshots are cached this long, so opening the app rarely touches D1. */
const CATALOG_TTL_S = 600;
const CATALOG_LIMIT = 500;

const LEVELS = ["school", "bachelor", "master", "phd", "postdoc", "professional", "any"];
const STATUSES = ["saved", "preparing", "submitted", "result"] as const;

export async function authUser(request: Request, env: Env, required: true): Promise<TelegramUser>;
export async function authUser(request: Request, env: Env, required: false): Promise<TelegramUser | null>;
/** Mini App requests carry `Authorization: tma <initData>`. */
export async function authUser(request: Request, env: Env, required: boolean): Promise<TelegramUser | null> {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("tma ")) {
    if (required) throw new HttpError(401, "telegram auth required");
    return null;
  }
  if (!env.BOT_TOKEN) throw new HttpError(503, "bot is not configured");
  return verifyInitData(header.slice(4), env.BOT_TOKEN);
}

interface UserRow {
  id: number;
  first_name: string;
  username: string | null;
  level: string | null;
  countries: string;
  fields: string;
  premium_until: string | null;
  bot_started: number;
}

export const isPremium = (u: Pick<UserRow, "premium_until"> | null, now = nowIso()) => !!u?.premium_until && u.premium_until > now;

/** Creates the user on first contact, refreshes the name otherwise. */
export async function upsertUser(env: Env, tg: TelegramUser, opts: { botStarted?: boolean } = {}): Promise<UserRow> {
  const now = nowIso();
  const row = await env.DB.prepare(
    `INSERT INTO users (id, first_name, username, bot_started, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET first_name = excluded.first_name, username = excluded.username,
       bot_started = MAX(users.bot_started, excluded.bot_started), updated_at = excluded.updated_at
     RETURNING id, first_name, username, level, countries, fields, premium_until, bot_started`,
  )
    .bind(tg.id, (tg.first_name ?? "").slice(0, 100), tg.username?.slice(0, 64) ?? null, opts.botStarted ? 1 : 0, now, now)
    .first<UserRow>();
  return row!;
}

// ---------- catalog ----------

interface CardJson {
  title_uz: string;
  summary_uz?: string;
  type: string;
  levels?: string[];
  fields_uz?: string[];
  host_countries?: string[];
  eligibility?: string;
  funding?: string;
  funding_details_uz?: string | null;
  deadline: string | null;
  deadline_text?: string | null;
  requirements_uz?: string[];
  documents_uz?: string[];
  official_url?: string | null;
}

export interface CatalogItem {
  id: number;
  title: string;
  type: string;
  countries: string[];
  deadline: string | null;
  approvedAt: string;
  locked?: true;
  summary?: string;
  levels?: string[];
  fields?: string[];
  eligibility?: string;
  funding?: string;
  fundingDetails?: string | null;
  deadlineText?: string | null;
  requirements?: string[];
  documents?: string[];
  officialUrl?: string | null;
  checkedAt?: string;
}

function toItem(id: number, card: CardJson, approvedAt: string, updatedAt: string, locked: boolean): CatalogItem {
  const base = { id, title: card.title_uz, type: card.type, countries: card.host_countries ?? [], deadline: card.deadline, approvedAt };
  if (locked) return { ...base, locked: true };
  return {
    ...base,
    summary: card.summary_uz ?? "",
    levels: card.levels ?? [],
    fields: card.fields_uz ?? [],
    eligibility: card.eligibility ?? "unknown",
    funding: card.funding ?? "unknown",
    fundingDetails: card.funding_details_uz ?? null,
    deadlineText: card.deadline_text ?? null,
    requirements: card.requirements_uz ?? [],
    documents: card.documents_uz ?? [],
    officialUrl: card.official_url ?? null,
    checkedAt: updatedAt,
  };
}

/** Builds the catalog for one tier straight from D1. */
export async function buildCatalog(env: Env, tier: "free" | "premium", now = new Date()) {
  const rows = (
    await env.DB.prepare(
      `SELECT id, card, approved_at, updated_at, link_status, link_checked_at FROM opportunities WHERE status = 'approved' ORDER BY approved_at DESC, id DESC LIMIT ?`,
    )
      .bind(CATALOG_LIMIT)
      .all<{ id: number; card: string; approved_at: string; updated_at: string; link_status: string | null; link_checked_at: string | null }>()
  ).results;
  const today = now.toISOString().slice(0, 10);
  const openUntil = new Date(now.getTime() - FREE_DELAY_DAYS * 86_400_000).toISOString();
  const items: CatalogItem[] = [];
  for (const r of rows) {
    const card = JSON.parse(r.card) as CardJson;
    if (card.deadline && card.deadline < today) continue;
    // A dead official page would send people nowhere: hide it until a moderator decides.
    if (r.link_status === "broken") continue;
    const locked = tier === "free" && r.approved_at > openUntil;
    const checkedAt = r.link_status === "ok" && r.link_checked_at && r.link_checked_at > r.updated_at ? r.link_checked_at : r.updated_at;
    items.push(toItem(r.id, card, r.approved_at, checkedAt, locked));
  }
  // A few approved success stories ride along, so the app needs no extra request for them.
  const stories = (
    await env.DB.prepare("SELECT id, author, program, year, text FROM stories WHERE status = 'approved' ORDER BY id DESC LIMIT 5").all<{
      id: number;
      author: string;
      program: string;
      year: number;
      text: string;
    }>()
  ).results;
  return { tier, generatedAt: now.toISOString(), freeDelayDays: FREE_DELAY_DAYS, items, stories };
}

/** GET /api/catalog: one cached snapshot per tier; filtering and matching happen in the app. */
export async function catalog(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const tg = await authUser(request, env, false);
  let tier: "free" | "premium" = "free";
  if (tg) {
    const u = await env.DB.prepare("SELECT premium_until FROM users WHERE id = ?").bind(tg.id).first<{ premium_until: string | null }>();
    if (isPremium(u)) tier = "premium";
  }
  const cache = caches.default;
  const key = new Request(`https://grantchi.uz/__cache/catalog/${tier}`);
  const hit = await cache.match(key);
  if (hit) return withNoStore(hit);
  const body = JSON.stringify(await buildCatalog(env, tier));
  const res = new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${CATALOG_TTL_S}` } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return withNoStore(res);
}

/** The cached copy may be public; the response to the app is not, since its tier depends on the user. */
function withNoStore(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set("cache-control", "private, no-store");
  return out;
}

// ---------- the user ----------

interface SavedRow {
  opportunity_id: number;
  status: string;
  docs_done: string;
  updated_at: string;
}

/** GET /api/me: profile and saved list, one round trip per app open. */
export async function me(request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const u = await upsertUser(env, tg);
  const saved = (
    await env.DB.prepare("SELECT opportunity_id, status, docs_done, updated_at FROM saved WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100")
      .bind(u.id)
      .all<SavedRow>()
  ).results;
  return {
    user: {
      id: u.id,
      firstName: u.first_name,
      level: u.level,
      countries: JSON.parse(u.countries) as string[],
      fields: JSON.parse(u.fields) as string[],
      premium: isPremium(u),
      premiumUntil: u.premium_until,
      botStarted: u.bot_started === 1,
    },
    saved: saved.map((s) => ({ opportunityId: s.opportunity_id, status: s.status, docsDone: JSON.parse(s.docs_done) as number[], updatedAt: s.updated_at })),
    limits: { freeSaved: FREE_SAVED_LIMIT, freeDelayDays: FREE_DELAY_DAYS },
    premiumStars: premiumPrice(env),
  };
}

const shortList = (v: unknown, max: number, len: number) =>
  Array.isArray(v) && v.length <= max && v.every((x) => typeof x === "string" && x.length > 0 && x.length <= len);

/** PUT /api/me/profile { level, countries, fields } */
export async function updateProfile(request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const body = await readJson<{ level?: unknown; countries?: unknown; fields?: unknown }>(request, 5000);
  if (body.level !== null && !(typeof body.level === "string" && LEVELS.includes(body.level))) throw new HttpError(400, "invalid level");
  if (!shortList(body.countries, 20, 12)) throw new HttpError(400, "invalid countries");
  if (!shortList(body.fields, 10, 60)) throw new HttpError(400, "invalid fields");
  await upsertUser(env, tg);
  await env.DB.prepare("UPDATE users SET level = ?, countries = ?, fields = ?, updated_at = ? WHERE id = ?")
    .bind(body.level, JSON.stringify(body.countries), JSON.stringify(body.fields), nowIso(), tg.id)
    .run();
  return { ok: true };
}

/** When each reminder goes out: 09:00 Tashkent (04:00 UTC), N days before the deadline. */
export function reminderTimes(deadline: string | null, now = new Date()): { days: number; sendAt: string }[] {
  if (!deadline) return [];
  const at = Date.parse(`${deadline}T04:00:00Z`);
  return REMINDER_DAYS.map((days) => ({ days, sendAt: new Date(at - days * 86_400_000).toISOString() })).filter((r) => r.sendAt > now.toISOString());
}

/** POST /api/me/saved { opportunityId }: saves it and schedules deadline reminders. */
export async function save(request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const body = await readJson<{ opportunityId?: unknown }>(request, 1000);
  const oppId = body.opportunityId;
  if (!Number.isSafeInteger(oppId)) throw new HttpError(400, "invalid opportunityId");
  const u = await upsertUser(env, tg);
  const premium = isPremium(u);

  const opp = await env.DB.prepare("SELECT id, deadline, approved_at FROM opportunities WHERE id = ? AND status = 'approved'")
    .bind(oppId)
    .first<{ id: number; deadline: string | null; approved_at: string }>();
  if (!opp) throw new HttpError(404, "opportunity not found");
  const openUntil = new Date(Date.now() - FREE_DELAY_DAYS * 86_400_000).toISOString();
  if (!premium && opp.approved_at > openUntil) throw new HttpError(402, "premium_required");

  const existing = (await env.DB.prepare("SELECT opportunity_id FROM saved WHERE user_id = ? LIMIT ?").bind(u.id, FREE_SAVED_LIMIT + 1).all<{ opportunity_id: number }>()).results;
  if (existing.some((r) => r.opportunity_id === opp.id)) return { saved: true, reminders: 0 };
  if (!premium && existing.length >= FREE_SAVED_LIMIT) throw new HttpError(402, "saved_limit");

  const now = nowIso();
  const times = reminderTimes(opp.deadline);
  const rem = env.DB.prepare("INSERT INTO reminders (user_id, opportunity_id, days_before, send_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO saved (user_id, opportunity_id, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING").bind(u.id, opp.id, now, now),
    ...times.map((t) => rem.bind(u.id, opp.id, t.days, t.sendAt)),
  ]);
  return { saved: true, reminders: times.length };
}

/** PATCH /api/me/saved/:id { status?, docsDone? } */
export async function updateSaved(oppId: number, request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const body = await readJson<{ status?: unknown; docsDone?: unknown }>(request, 2000);
  const sets: string[] = [];
  const binds: unknown[] = [];
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status as (typeof STATUSES)[number])) throw new HttpError(400, "invalid status");
    sets.push("status = ?");
    binds.push(body.status);
  }
  if (body.docsDone !== undefined) {
    const d = body.docsDone;
    if (!Array.isArray(d) || d.length > 50 || !d.every((i) => Number.isInteger(i) && i >= 0 && i < 50)) throw new HttpError(400, "invalid docsDone");
    sets.push("docs_done = ?");
    binds.push(JSON.stringify([...new Set(d as number[])].sort((a, b) => a - b)));
  }
  if (!sets.length) throw new HttpError(400, "nothing to update");
  const res = await env.DB.prepare(`UPDATE saved SET ${sets.join(", ")}, updated_at = ? WHERE user_id = ? AND opportunity_id = ?`)
    .bind(...binds, nowIso(), tg.id, oppId)
    .run();
  if (!res.meta.changes) throw new HttpError(404, "not saved");
  return { ok: true };
}

/** DELETE /api/me/saved/:id: removes it and its pending reminders. */
export async function unsave(oppId: number, request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM saved WHERE user_id = ? AND opportunity_id = ?").bind(tg.id, oppId),
    env.DB.prepare("DELETE FROM reminders WHERE user_id = ? AND opportunity_id = ? AND sent_at IS NULL").bind(tg.id, oppId),
  ]);
  return { ok: true };
}
