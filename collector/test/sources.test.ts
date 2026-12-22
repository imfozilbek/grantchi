import { describe, expect, it } from "vitest";
import { Router } from "../src/ai/router.js";
import { parseLinks, parsePage, parseSitemap } from "../src/parsers/html.js";
import { parseFeed } from "../src/parsers/rss.js";
import { parseZindi } from "../src/parsers/zindi.js";
import { run } from "../src/pipeline.js";
import { SOURCES } from "../src/sources.js";
import type { Source } from "../src/types.js";

const src = (over: Partial<Source>): Source => ({ id: "s", name: "Example Programme", kind: "links", url: "https://ex.org/news/", everyHours: 24, ...over });
const long = (s: string) => `<p>${s}</p>` + "<p>Applicants from all countries may apply for a fully funded master's degree.</p>".repeat(5);

describe("parsePage", () => {
  const source = src({ kind: "page", url: "https://ex.org/apply" });

  it("makes one official item whose key follows the text", () => {
    const a = parsePage(`<html><body><main>${long("Deadline: 1 March 2027")}</main></body></html>`, source);
    const b = parsePage(`<html><body><main>${long("Deadline: 1 March 2027")}</main></body></html>`, source);
    const c = parsePage(`<html><body><main>${long("Deadline: 5 March 2027")}</main></body></html>`, source);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ url: "https://ex.org/apply", title: "Example Programme", official: true, publishedAt: null });
    expect(a[0]!.key).toBe(b[0]!.key);
    expect(a[0]!.key).not.toBe(c[0]!.key);
  });

  it("falls back to the whole page when <main> holds only a heading", () => {
    const [item] = parsePage(`<html><body><main><h1>Apply</h1></main><div>${long("Deadline: 1 March 2027")}</div></body></html>`, source);
    expect(item!.text).toContain("Deadline: 1 March 2027");
    expect(item!.text).not.toMatch(/doctype/i);
  });

  it("ignores pages with almost no text (rendered by JavaScript)", () => {
    expect(parsePage(`<html><body><div id="app"></div><script>x()</script></body></html>`, source)).toEqual([]);
  });
});

describe("parseLinks", () => {
  const html = `<html><body>
    <nav><a href="/about">About</a></nav>
    <a href="/news/call-2027-1"><img src="x.png"></a>
    <a href="/news/call-2027-1">Call for applications 2027</a>
    <a href="https://ex.org/news/old-2">Old call for grants</a><span><a href="/news/old-2">Completed</a></span>
    <a href="/news/online-3">Online hackathon</a>
    <a href="/news/">All news</a>
    <a href="mailto:a@ex.org">Mail</a>
  </body></html>`;

  it("keeps matching links once, with the longest text, as absolute URLs", () => {
    const items = parseLinks(html, src({ match: "/news/[a-z0-9-]+$" }));
    expect(items.map((i) => [i.url, i.title])).toEqual([
      ["https://ex.org/news/call-2027-1", "Call for applications 2027"],
      ["https://ex.org/news/old-2", "Old call for grants"],
      ["https://ex.org/news/online-3", "Online hackathon"],
    ]);
  });

  it("drops a page when any of its links has excluded text", () => {
    const items = parseLinks(html, src({ match: "/news/[a-z0-9-]+$", textExclude: "completed" }));
    expect(items.map((i) => i.url)).not.toContain("https://ex.org/news/old-2");
  });

  it("filters by URL and text patterns and caps the count", () => {
    expect(parseLinks(html, src({ match: "/news/", exclude: "old", textMatch: "online" })).map((i) => i.title)).toEqual(["Online hackathon"]);
    expect(parseLinks(html, src({ match: "/news/[a-z0-9-]+$", maxLinks: 1 }))).toHaveLength(1);
  });
});

describe("parseSitemap", () => {
  it("reads matching URLs with lastmod as the date and a title from the slug", () => {
    const xml = `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://grantgo.uz</loc></url>
      <url><loc>https://grantgo.uz/grant/stanford-summer-2027</loc><lastmod>2026-12-21T07:34:39+00:00</lastmod></url>
      <url><loc>https://grantgo.uz/blog/tips</loc><lastmod>2026-12-20T00:00:00+00:00</lastmod></url>
    </urlset>`;
    expect(parseSitemap(xml, src({ kind: "sitemap", match: "/grant/" }))).toEqual([
      { sourceId: "s", url: "https://grantgo.uz/grant/stanford-summer-2027", title: "stanford summer 2027", text: "", publishedAt: "2026-12-21T07:34:39.000Z" },
    ]);
  });
});

describe("parseZindi", () => {
  it("keeps open public competitions with their deadline", () => {
    const json = JSON.stringify({
      data: [
        { id: "open-one", title: "Open One", open: true, reward: "$5 000 USD", end_time: "2027-02-14T23:59:00.000Z", start_time: "2026-11-09T13:00:00.000Z" },
        { id: "closed", title: "Closed", open: false },
        { id: "private", title: "Private", open: true, secret_code_required: true },
      ],
    });
    const items = parseZindi(json, "zindi");
    expect(items.map((i) => i.url)).toEqual(["https://zindi.africa/competitions/open-one"]);
    expect(items[0]!.text).toContain("Submission deadline: 2027-02-14");
    expect(items[0]!.publishedAt).toBeNull();
  });
});

describe("parseFeed links", () => {
  it("decodes entities in item links", () => {
    const xml = `<rss><channel><item><title>CFP</title><link>http://ex.org/cfp?id=1&amp;o=2</link></item></channel></rss>`;
    expect(parseFeed(xml, "w")[0]!.url).toBe("http://ex.org/cfp?id=1&o=2");
  });
});

describe("watched pages in a run", () => {
  it("sends a page to the AI again only after its text changed", async () => {
    const source = src({ id: "p", kind: "page", url: "https://ex.org/apply", everyHours: 168 });
    let page = long("Deadline: 1 March 2027");
    let aiCalls = 0;
    const card = {
      is_opportunity: true, skip_reason: null, title_uz: "Namuna", summary_uz: "Magistratura uchun grant.", type: "scholarship", levels: ["master"],
      fields_uz: [], host_countries: ["GB"], eligibility: "all", funding: "full", funding_details_uz: null, deadline: "2027-03-01",
      deadline_text: null, requirements_uz: [], documents_uz: [], official_url: "https://ex.org/apply", confidence: 0.9,
    };
    const f = async (url: string | URL | Request) => {
      if (String(url) === source.url) return new Response(`<html><body><main>${page}</main></body></html>`);
      aiCalls++;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(card) } }] }));
    };
    const router = () => new Router([{ id: "a", baseUrl: "https://a", apiKey: "k", model: "m" }], f);
    const state = { seen: {} as Record<string, string>, lastChecked: {} };
    const opts = { now: new Date("2026-12-22T00:00:00Z"), maxItems: 10, maxAgeDays: 45, force: true, fetchImpl: f };

    const first = await run([source], state, router(), opts);
    expect(first.drafts[0]).toMatchObject({ sourceUrl: "https://ex.org/apply" });
    for (const fp of first.processed) state.seen[fp] = "2026-12-22";

    await run([source], state, router(), opts);
    expect(aiCalls).toBe(1);

    page = long("Deadline: 5 March 2027");
    const changed = await run([source], state, router(), opts);
    expect(aiCalls).toBe(2);
    expect(changed.drafts).toHaveLength(1);
  });
});

describe("SOURCES", () => {
  it("has unique ids and valid patterns", () => {
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
    for (const s of SOURCES) {
      for (const re of [s.match, s.exclude, s.textMatch, s.textExclude]) if (re) expect(() => new RegExp(re)).not.toThrow();
      if (s.kind === "links" || s.kind === "sitemap") expect(s.fetchArticle, s.id).toBe(true);
    }
  });
});
