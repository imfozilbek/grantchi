import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "../src/app";
import { isDigestTime, pickForDigest, weekOf } from "../src/digest";
import worker from "../src/index";

afterEach(() => vi.restoreAllMocks());

const now = new Date("2027-01-11T06:00:00Z"); // a Monday
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const item = (id: number, approvedDaysAgo: number, o: Partial<CatalogItem> = {}): CatalogItem => ({
  id, title: `I${id}`, type: "scholarship", countries: ["KR"], deadline: "2027-03-01", approvedAt: ago(approvedDaysAgo),
  levels: ["master"], eligibility: "all", funding: "full", ...o,
});
const user = (o: Record<string, unknown> = {}) => ({ id: 1, level: "master", countries: '["KR"]', fields: "[]", premium_until: null, ...o });

describe("digest timing", () => {
  it("keys weeks by Monday and runs on Mondays from 05:00 UTC", () => {
    expect(weekOf(new Date("2027-01-11T06:00:00Z"))).toBe("2027-01-11");
    expect(weekOf(new Date("2027-01-17T23:00:00Z"))).toBe("2027-01-11");
    expect(isDigestTime(new Date("2027-01-11T05:00:00Z"))).toBe(true);
    expect(isDigestTime(new Date("2027-01-11T04:50:00Z"))).toBe(false);
    expect(isDigestTime(new Date("2027-01-12T06:00:00Z"))).toBe(false);
  });
});

describe("pickForDigest", () => {
  const items = [item(1, 2), item(2, 9), item(3, 9, { levels: ["phd"] }), item(4, 20), item(5, 1, { locked: true })];
  it("gives free users what unlocked this week, premium users what is new", () => {
    expect(pickForDigest(items, user(), now).map((i) => i.id)).toEqual([2]);
    expect(pickForDigest(items, user({ premium_until: "2099-01-01" }), now).map((i) => i.id)).toEqual([1]);
  });
});

describe("digest via cron", () => {
  it("sends once per week to users with matches and marks everyone done", async () => {
    const card = JSON.stringify({ title_uz: "Yangi grant", type: "grant", levels: ["master"], host_countries: ["KR"], eligibility: "all", funding: "full", deadline: "2027-03-01" });
    await env.DB.prepare(
      `INSERT INTO opportunities (fingerprint, status, source_id, source_url, collected_at, provider, model, title_uz, type, deadline, card, approved_at, updated_at)
       VALUES ('dg1', 'approved', 's', 'u', ?, 'p', 'm', 'Yangi grant', 'grant', '2027-03-01', ?, ?, ?)`,
    ).bind(ago(9), card, ago(9), ago(9)).run();
    const t = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, first_name, level, countries, bot_started, created_at, updated_at) VALUES (61, 'A', 'master', '[\"KR\"]', 1, ?, ?)").bind(t, t),
      env.DB.prepare("INSERT INTO users (id, first_name, level, countries, bot_started, created_at, updated_at) VALUES (62, 'B', 'phd', '[]', 1, ?, ?)").bind(t, t),
    ]);
    const sent: number[] = [];
    const real = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("api.telegram.org")) {
        sent.push(JSON.parse(String(init?.body)).chat_id);
        return Response.json({ ok: true, result: {} });
      }
      return real(input, init);
    });
    const run = async () => {
      const ctx = createExecutionContext();
      await worker.scheduled(createScheduledController({ scheduledTime: now.getTime(), cron: "*/10 * * * *" }), env, ctx);
      await waitOnExecutionContext(ctx);
    };
    await run();
    expect(sent).toContain(61);
    expect(sent).not.toContain(62); // a PhD profile has no fitting master's grant
    const done = await env.DB.prepare("SELECT id, digest_week FROM users WHERE id IN (61, 62) ORDER BY id").all();
    expect(done.results).toEqual([{ id: 61, digest_week: "2027-01-11" }, { id: 62, digest_week: "2027-01-11" }]);

    sent.length = 0;
    await run();
    expect(sent).toEqual([]);
  });
});
