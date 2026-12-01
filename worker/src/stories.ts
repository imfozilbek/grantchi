import { authUser, upsertUser } from "./app.js";
import { HttpError, type Env, nowIso, readJson } from "./http.js";

const LIST_LIMIT = 20;
const CACHE_TTL_S = 600;

interface StoryRow {
  id: number;
  author: string;
  program: string;
  year: number;
  text: string;
  status: string;
  created_at: string;
}

const toStory = (r: StoryRow) => ({ id: r.id, author: r.author, program: r.program, year: r.year, text: r.text, status: r.status, createdAt: r.created_at });

/** POST /api/me/stories { program, year, text } — one waiting story per user. */
export async function submitStory(request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const body = await readJson<{ program?: unknown; year?: unknown; text?: unknown }>(request, 5000);
  const program = typeof body.program === "string" ? body.program.trim() : "";
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const year = body.year;
  const thisYear = new Date().getUTCFullYear();
  if (program.length < 3 || program.length > 120) throw new HttpError(400, "invalid program");
  if (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > thisYear + 1) throw new HttpError(400, "invalid year");
  if (text.length < 40 || text.length > 1500) throw new HttpError(400, "invalid text");
  const user = await upsertUser(env, tg);
  const waiting = await env.DB.prepare("SELECT id FROM stories WHERE user_id = ? AND status = 'draft' LIMIT 1").bind(user.id).first();
  if (waiting) throw new HttpError(409, "story_waiting");
  await env.DB.prepare("INSERT INTO stories (user_id, author, program, year, text, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(user.id, user.first_name || "Foydalanuvchi", program, year, text, nowIso())
    .run();
  return { ok: true };
}

/** GET /api/stories — approved stories, one cached snapshot for everyone. */
export async function listStories(env: Env, ctx: ExecutionContext): Promise<Response> {
  const key = new Request("https://grantchi.uz/__cache/stories");
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const rows = (
    await env.DB.prepare("SELECT id, author, program, year, text, status, created_at FROM stories WHERE status = 'approved' ORDER BY id DESC LIMIT ?")
      .bind(LIST_LIMIT)
      .all<StoryRow>()
  ).results;
  const res = new Response(JSON.stringify({ items: rows.map(({ status: _s, ...r }) => toStory({ ...r, status: "approved" })) }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${CACHE_TTL_S}` },
  });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}

/** GET /api/admin/stories?status=draft */
export async function listStoriesForModeration(url: URL, env: Env) {
  const status = url.searchParams.get("status") ?? "draft";
  if (!["draft", "approved", "rejected"].includes(status)) throw new HttpError(400, "unknown status");
  const rows = (
    await env.DB.prepare("SELECT id, author, program, year, text, status, created_at FROM stories WHERE status = ? ORDER BY id DESC LIMIT 50")
      .bind(status)
      .all<StoryRow>()
  ).results;
  return { items: rows.map(toStory) };
}

/** POST /api/admin/stories/:id { action: "approve" | "reject" } */
export async function decideStory(id: number, request: Request, env: Env, moderator: string) {
  const body = await readJson<{ action?: unknown }>(request, 1000);
  if (body.action !== "approve" && body.action !== "reject") throw new HttpError(400, "action must be approve or reject");
  const status = body.action === "approve" ? "approved" : "rejected";
  const res = await env.DB.prepare("UPDATE stories SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ? AND status = 'draft'")
    .bind(status, nowIso(), moderator, id)
    .run();
  if (!res.meta.changes) throw new HttpError(409, "not a draft");
  if (status === "approved") await caches.default.delete(new Request("https://grantchi.uz/__cache/stories"));
  return { id, status };
}
