import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { reminderTimes } from "../src/app";
import worker from "../src/index";
import { channelPost } from "../src/bot";
import { signInitData, verifyInitData } from "../src/telegram";
import guides from "../public/app/guides.json";

const BASE = "https://grantchi.uz";
const req = (url: string, init?: RequestInit) => new Request(url, init) as Request<unknown, IncomingRequestCfProperties>;

async function call(path: string, init: RequestInit = {}) {
  const ctx = createExecutionContext();
  const res = await worker.fetch(req(`${BASE}${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return res;
}

let userSeq = 1000;
async function tma(id = ++userSeq, name = "Dilnoza") {
  const data = await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id, first_name: name }) }, env.BOT_TOKEN!);
  return { id, auth: `tma ${data}` };
}

const asUser = (auth: string, path: string, init: RequestInit = {}) =>
  call(path, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: auth } });

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

let oppSeq = 0;
async function approved(opts: { approvedDaysAgo?: number; deadline?: string | null; title?: string } = {}) {
  oppSeq++;
  const card = {
    title_uz: opts.title ?? `Imkoniyat ${oppSeq}`,
    summary_uz: "Qisqacha",
    type: "scholarship",
    levels: ["master"],
    host_countries: ["KR"],
    eligibility: "all",
    funding: "full",
    deadline: opts.deadline === undefined ? inDays(40) : opts.deadline,
    requirements_uz: ["Diplom"],
    documents_uz: ["Pasport", "Diplom"],
    official_url: "https://example.org",
  };
  const at = daysAgo(opts.approvedDaysAgo ?? 10);
  const row = await env.DB.prepare(
    `INSERT INTO opportunities (fingerprint, status, source_id, source_url, collected_at, provider, model, title_uz, type, deadline, card, approved_at, updated_at)
     VALUES (?, 'approved', 's', 'https://s', ?, 'p', 'm', ?, 'scholarship', ?, ?, ?, ?) RETURNING id`,
  )
    .bind(`app-${oppSeq}`, at, card.title_uz, card.deadline, JSON.stringify(card), at, at)
    .first<{ id: number }>();
  return row!.id;
}

const tgCalls: { method: string; body: Record<string, unknown> }[] = [];
function mockTelegram(fail403For: number[] = []) {
  tgCalls.length = 0;
  const real = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.startsWith("https://api.telegram.org/")) {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      tgCalls.push({ method: url.split("/").pop()!, body });
      if (fail403For.includes(body.chat_id as number)) return Response.json({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" });
      return Response.json({ ok: true, result: {} });
    }
    return real(input, init);
  });
}

afterEach(() => vi.restoreAllMocks());

describe("Telegram init data", () => {
  it("accepts a valid signature and rejects tampering or age", async () => {
    const data = await signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: '{"id":7,"first_name":"A"}' }, "tok");
    expect((await verifyInitData(data, "tok")).id).toBe(7);
    await expect(verifyInitData(data.replace("%22A%22", "%22B%22"), "tok")).rejects.toThrow(/bad signature/);
    await expect(verifyInitData(data, "other")).rejects.toThrow(/bad signature/);
    await expect(verifyInitData(data, "tok", Date.now() + 2 * 86_400_000)).rejects.toThrow(/expired/);
  });

  it("guards the user API", async () => {
    expect((await call("/api/me")).status).toBe(401);
    expect((await call("/api/me", { headers: { authorization: "tma hash=00" } })).status).toBe(401);
  });
});

describe("catalog", () => {
  it("hides details of new items from free users and shows them to premium", async () => {
    const old = await approved({ approvedDaysAgo: 10, title: "Eski" });
    const fresh = await approved({ approvedDaysAgo: 1, title: "Yangi" });
    await approved({ approvedDaysAgo: 20, deadline: "2020-01-01" });
    await caches.default.delete(new Request("https://grantchi.uz/__cache/catalog/free"));
    await caches.default.delete(new Request("https://grantchi.uz/__cache/catalog/premium"));

    type Cat = { tier: string; items: { id: number; locked?: boolean; documents?: string[] }[] };
    const free = (await (await call("/api/catalog")).json()) as Cat;
    expect(free.tier).toBe("free");
    expect(free.items.find((i) => i.id === old)?.documents).toEqual(["Pasport", "Diplom"]);
    expect(free.items.find((i) => i.id === fresh)).toMatchObject({ locked: true });
    expect(free.items.find((i) => i.id === fresh)?.documents).toBeUndefined();
    expect(free.items.every((i) => i.id !== old - 99)).toBe(true);
    expect(free.items.some((i) => (i as { deadline?: string }).deadline === "2020-01-01")).toBe(false);

    const u = await tma();
    await asUser(u.auth, "/api/me");
    await env.DB.prepare("UPDATE users SET premium_until = ? WHERE id = ?").bind(new Date(Date.now() + 86_400_000).toISOString(), u.id).run();
    const prem = (await (await asUser(u.auth, "/api/catalog")).json()) as Cat;
    expect(prem.tier).toBe("premium");
    expect(prem.items.find((i) => i.id === fresh)?.locked).toBeUndefined();
  });

  it("hides cards with a broken official link and dates the last good check", async () => {
    const broken = await approved();
    const checked = await approved();
    await env.DB.prepare("UPDATE opportunities SET link_status = 'broken', link_checked_at = ? WHERE id = ?").bind(new Date().toISOString(), broken).run();
    const when = new Date().toISOString();
    await env.DB.prepare("UPDATE opportunities SET link_status = 'ok', link_checked_at = ? WHERE id = ?").bind(when, checked).run();
    const { buildCatalog } = await import("../src/app");
    const cat = await buildCatalog(env, "premium");
    expect(cat.items.some((i) => i.id === broken)).toBe(false);
    expect(cat.items.find((i) => i.id === checked)?.checkedAt).toBe(when);
  });

  it("serves the snapshot from cache, privately", async () => {
    await call("/api/catalog");
    const res = await call("/api/catalog");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("profile and saved", () => {
  it("creates the user and saves the profile", async () => {
    const u = await tma(undefined, "Aziz");
    const me = (await (await asUser(u.auth, "/api/me")).json()) as { user: { firstName: string; premium: boolean }; saved: unknown[] };
    expect(me.user).toMatchObject({ firstName: "Aziz", premium: false });
    expect(me.saved).toEqual([]);

    const put = (body: unknown) => asUser(u.auth, "/api/me/profile", { method: "PUT", body: JSON.stringify(body) });
    expect((await put({ level: "master", countries: ["KR", "TR"], fields: ["IT"] })).status).toBe(200);
    expect((await put({ level: "wizard", countries: [], fields: [] })).status).toBe(400);
    const again = (await (await asUser(u.auth, "/api/me")).json()) as { user: { level: string; countries: string[] } };
    expect(again.user).toMatchObject({ level: "master", countries: ["KR", "TR"] });
  });

  it("saves with reminders, tracks progress, enforces free limits", async () => {
    const u = await tma();
    const save = (id: number) => asUser(u.auth, "/api/me/saved", { method: "POST", body: JSON.stringify({ opportunityId: id }) });

    const a = await approved({ deadline: inDays(40) });
    expect(await (await save(a)).json()).toEqual({ saved: true, reminders: 3 });
    expect(await (await save(a)).json()).toEqual({ saved: true, reminders: 0 });
    const reminders = await env.DB.prepare("SELECT days_before FROM reminders WHERE user_id = ? ORDER BY days_before").bind(u.id).all();
    expect(reminders.results.map((r) => r.days_before)).toEqual([1, 7, 30]);

    expect((await save(await approved({ approvedDaysAgo: 1 }))).status).toBe(402); // new item: premium only
    expect((await save(999999)).status).toBe(404);

    await save(await approved());
    await save(await approved());
    const over = await save(await approved());
    expect(over.status).toBe(402);
    expect(await over.json()).toEqual({ error: "saved_limit" });

    const patch = (body: unknown) => asUser(u.auth, `/api/me/saved/${a}`, { method: "PATCH", body: JSON.stringify(body) });
    expect((await patch({ status: "preparing", docsDone: [1, 0, 1] })).status).toBe(200);
    expect((await patch({ status: "won" })).status).toBe(400);
    const me = (await (await asUser(u.auth, "/api/me")).json()) as { saved: { opportunityId: number; status: string; docsDone: number[] }[] };
    expect(me.saved.find((s) => s.opportunityId === a)).toMatchObject({ status: "preparing", docsDone: [0, 1] });

    expect((await asUser(u.auth, `/api/me/saved/${a}`, { method: "DELETE" })).status).toBe(200);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM reminders WHERE user_id = ? AND opportunity_id = ?").bind(u.id, a).first<{ n: number }>();
    expect(left?.n).toBe(0);
  });

  it("schedules reminders at 09:00 Tashkent and skips past ones", () => {
    const now = new Date("2027-01-01T00:00:00Z");
    expect(reminderTimes("2027-01-31", now)).toEqual([
      { days: 30, sendAt: "2027-01-01T04:00:00.000Z" },
      { days: 7, sendAt: "2027-01-24T04:00:00.000Z" },
      { days: 1, sendAt: "2027-01-30T04:00:00.000Z" },
    ]);
    expect(reminderTimes("2027-01-05", now).map((r) => r.days)).toEqual([1]);
    expect(reminderTimes(null, now)).toEqual([]);
  });
});

describe("bot", () => {
  const hook = (update: unknown, secret = "hook-secret") =>
    call("/api/bot/webhook", { method: "POST", headers: { "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });

  it("rejects calls without the webhook secret", async () => {
    expect((await hook({}, "nope")).status).toBe(401);
  });

  it("greets on /start with the app button and opens cards from deep links", async () => {
    mockTelegram();
    await hook({ message: { chat: { id: 501, type: "private" }, from: { id: 501, first_name: "Kamola" }, text: "/start" } });
    expect(tgCalls[0]?.method).toBe("sendMessage");
    expect(String(tgCalls[0]?.body.text)).toContain("Salom, Kamola!");
    expect(JSON.stringify(tgCalls[0]?.body.reply_markup)).toContain("https://grantchi.uz/app/");
    const u = await env.DB.prepare("SELECT bot_started FROM users WHERE id = 501").first<{ bot_started: number }>();
    expect(u?.bot_started).toBe(1);

    await hook({ message: { chat: { id: 501, type: "private" }, from: { id: 501 }, text: "/start o42" } });
    expect(JSON.stringify(tgCalls[1]?.body.reply_markup)).toContain("https://grantchi.uz/app/#/o/42");

    await hook({ message: { chat: { id: 501, type: "private" }, from: { id: 501 }, text: "/start gmotivatsion-xat" } });
    expect(JSON.stringify(tgCalls[2]?.body.reply_markup)).toContain("https://grantchi.uz/app/#/g/motivatsion-xat");
    await hook({ message: { chat: { id: 501, type: "private" }, from: { id: 501 }, text: "/qollanmalar" } });
    expect(JSON.stringify(tgCalls[3]?.body.reply_markup)).toContain("https://grantchi.uz/app/#/guides");
  });

  it("marks an application submitted from a reminder button", async () => {
    mockTelegram();
    const u = await tma(777);
    const a = await approved();
    await asUser(u.auth, "/api/me/saved", { method: "POST", body: JSON.stringify({ opportunityId: a }) });
    await hook({ callback_query: { id: "cb1", from: { id: 777 }, data: `sub:${a}` } });
    const s = await env.DB.prepare("SELECT status FROM saved WHERE user_id = 777 AND opportunity_id = ?").bind(a).first<{ status: string }>();
    expect(s?.status).toBe("submitted");
    expect(tgCalls.at(-1)?.method).toBe("answerCallbackQuery");
  });
});

describe("reminders cron", () => {
  it("sends due reminders once, skips submitted ones and stops on blocked users", async () => {
    mockTelegram([902]);
    const users = [901, 902, 903];
    const a = await approved({ deadline: inDays(5) });
    for (const id of users) {
      const u = await tma(id);
      await asUser(u.auth, "/api/me");
      await asUser(u.auth, "/api/me/saved", { method: "POST", body: JSON.stringify({ opportunityId: a }) });
    }
    await env.DB.prepare("UPDATE users SET bot_started = 1 WHERE id IN (901, 902, 903)").run();
    await env.DB.prepare("UPDATE saved SET status = 'submitted' WHERE user_id = 903").run();
    // Make the 1-day reminders due now.
    await env.DB.prepare("UPDATE reminders SET send_at = ? WHERE opportunity_id = ?").bind(daysAgo(0.01), a).run();

    const run = async () => {
      const ctx = createExecutionContext();
      await worker.scheduled(createScheduledController({ scheduledTime: Date.now(), cron: "*/10 * * * *" }), env, ctx);
      await waitOnExecutionContext(ctx);
    };
    tgCalls.length = 0;
    await run();
    const sentTo = tgCalls.filter((c) => c.method === "sendMessage").map((c) => c.body.chat_id);
    expect(sentTo.sort()).toEqual([901, 902]);
    expect(String(tgCalls[0]?.body.text)).toContain("Muddat yaqin");

    const blocked = await env.DB.prepare("SELECT bot_started FROM users WHERE id = 902").first<{ bot_started: number }>();
    expect(blocked?.bot_started).toBe(0);

    tgCalls.length = 0;
    await run();
    expect(tgCalls.filter((c) => c.method === "sendMessage")).toEqual([]);
  });
});

describe("channel posts", () => {
  it("formats the post with escaped text and the key facts", () => {
    const text = channelPost({ title_uz: "GKS <2027>", type: "scholarship", summary_uz: "To‘liq grant", deadline: "2027-02-25", funding: "full", requirements_uz: ["Diplom"] });
    expect(text).toContain("<b>Stipendiya: GKS &lt;2027&gt;</b>");
    expect(text).toContain("• Muddat: 25-fevral 2027\n• To‘liq moliyalash");
    expect(text).toContain("• Diplom");
  });
});

describe("guides.json", () => {
  type Guide = { id: string; title: string; minutes: number; summary: string; sections: { h?: string; p?: string[]; li?: string[] }[] };
  const list = guides as Guide[];

  it("has unique link-safe ids and complete guides", () => {
    expect(new Set(list.map((g) => g.id)).size).toBe(list.length);
    for (const g of list) {
      // The id travels in t.me/<bot>?start=g<id>: Telegram allows [A-Za-z0-9_-], up to 64 characters.
      expect(g.id, g.id).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(g.title.length).toBeGreaterThan(5);
      expect(g.summary.length).toBeGreaterThan(20);
      expect(g.minutes).toBeGreaterThan(0);
      expect(g.sections.length).toBeGreaterThan(0);
      for (const s of g.sections) expect((s.p?.length ?? 0) + (s.li?.length ?? 0), g.id).toBeGreaterThan(0);
    }
  });

  it("is in Uzbek Latin only", () => {
    expect(JSON.stringify(guides)).not.toMatch(/[\u0400-\u04FF]/);
  });
});
