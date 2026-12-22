import { decide, listForModeration, requireModerator, unpublish } from "./admin.js";
import { listSourceHealth, saveSourceHealth } from "./sources.js";
import { catalog, me, save, unsave, updateProfile, updateSaved } from "./app.js";
import { postGuideToChannel, postToChannel, setupBot, webhook } from "./bot.js";
import { error, HttpError, json, type Env } from "./http.js";
import { checkIngestSecret, ingestDrafts, ingestUsage, listApproved, saveLinkChecks } from "./ingest.js";
import { createInvoice } from "./premium.js";
import { runScheduled } from "./scheduled.js";
import { decideStory, listStories, listStoriesForModeration, submitStory } from "./stories.js";

async function route(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method;

  // Mini App, signed with Telegram init data.
  if (pathname === "/api/catalog" && method === "GET") return catalog(request, env, ctx);
  if (pathname === "/api/me" && method === "GET") return json(await me(request, env));
  if (pathname === "/api/me/profile" && method === "PUT") return json(await updateProfile(request, env));
  if (pathname === "/api/me/saved" && method === "POST") return json(await save(request, env));
  if (pathname === "/api/me/premium/invoice" && method === "POST") return json(await createInvoice(request, env));
  if (pathname === "/api/me/stories" && method === "POST") return json(await submitStory(request, env));
  if (pathname === "/api/stories" && method === "GET") return listStories(env, ctx);
  const saved = pathname.match(/^\/api\/me\/saved\/(\d+)$/);
  if (saved) {
    if (method === "PATCH") return json(await updateSaved(Number(saved[1]), request, env));
    if (method === "DELETE") return json(await unsave(Number(saved[1]), request, env));
  }

  // Telegram bot.
  if (pathname === "/api/bot/webhook" && method === "POST") {
    await webhook(request, env);
    return json({ ok: true });
  }

  // Collector (GitHub Actions) and one-off setup, bearer secret.
  if (pathname.startsWith("/api/internal/")) {
    await checkIngestSecret(request, env);
    if (method === "POST" && pathname === "/api/internal/drafts") return json(await ingestDrafts(request, env));
    if (method === "POST" && pathname === "/api/internal/ai-usage") return json(await ingestUsage(request, env));
    if (method === "POST" && pathname === "/api/internal/bot-setup") return json(await setupBot(env));
    if (method === "GET" && pathname === "/api/internal/approved") return json(await listApproved(url, env));
    if (method === "POST" && pathname === "/api/internal/link-checks") return json(await saveLinkChecks(request, env));
    if (method === "POST" && pathname === "/api/internal/source-health") return json(await saveSourceHealth(request, env));
    return error(404, "not found");
  }

  // Moderation, behind Cloudflare Access.
  if (pathname.startsWith("/api/admin/")) {
    const moderator = await requireModerator(request, env);
    if (method === "GET" && pathname === "/api/admin/opportunities") return json(await listForModeration(url, env));
    const m = pathname.match(/^\/api\/admin\/opportunities\/(\d+)$/);
    if (method === "POST" && m) return json(await decide(Number(m[1]), request, env, moderator));
    const post = pathname.match(/^\/api\/admin\/opportunities\/(\d+)\/post$/);
    if (method === "POST" && post) return json(await postToChannel(Number(post[1]), env));
    const guidePost = pathname.match(/^\/api\/admin\/guides\/([a-z0-9-]{1,40})\/post$/);
    if (method === "POST" && guidePost) return json(await postGuideToChannel(guidePost[1]!, env));
    const unpub = pathname.match(/^\/api\/admin\/opportunities\/(\d+)\/unpublish$/);
    if (method === "POST" && unpub) return json(await unpublish(Number(unpub[1]), env, moderator));
    if (method === "GET" && pathname === "/api/admin/me") return json({ email: moderator });
    if (method === "GET" && pathname === "/api/admin/sources") return json(await listSourceHealth(env));
    if (method === "GET" && pathname === "/api/admin/stories") return json(await listStoriesForModeration(url, env));
    const story = pathname.match(/^\/api\/admin\/stories\/(\d+)$/);
    if (method === "POST" && story) return json(await decideStory(Number(story[1]), request, env, moderator));
    return error(404, "not found");
  }

  return error(404, "not found");
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return error(e.status, e.message);
      console.error(e);
      return error(500, "internal error");
    }
  },

  async scheduled(controller, env, _ctx): Promise<void> {
    const done = await runScheduled(controller.scheduledTime, env);
    if (done.length) console.log(`scheduled: ${done.join(", ")}`);
  },
} satisfies ExportedHandler<Env>;
