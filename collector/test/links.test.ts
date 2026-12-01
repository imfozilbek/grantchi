import { describe, expect, it } from "vitest";
import { checkAllLinks, checkLink, classify } from "../src/links.js";

describe("classify", () => {
  it("only calls clearly missing pages broken", () => {
    expect(classify(200)).toBe("ok");
    expect(classify(301)).toBe("ok");
    expect(classify(404)).toBe("broken");
    expect(classify(410)).toBe("broken");
    expect(classify(403)).toBe("unknown");
    expect(classify(429)).toBe("unknown");
    expect(classify(503)).toBe("unknown");
    expect(classify("network")).toBe("broken");
  });
});

describe("checkLink", () => {
  it("handles missing links, errors and timeouts", async () => {
    expect(await checkLink(null)).toBe("unknown");
    expect(await checkLink("https://x", async () => new Response("", { status: 404 }))).toBe("broken");
    expect(await checkLink("https://x", async () => { throw new TypeError("fetch failed"); })).toBe("broken");
    const timeout = Object.assign(new Error("t"), { name: "TimeoutError" });
    expect(await checkLink("https://x", async () => { throw timeout; })).toBe("unknown");
  });
});

describe("checkAllLinks", () => {
  it("pages through approved cards and reports in batches", async () => {
    const items = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, officialUrl: i === 4 ? "https://gone" : `https://ok/${i}` }));
    const reports: number[] = [];
    const fetchImpl = async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/internal/approved")) {
        const after = Number(new URL(url).searchParams.get("after"));
        const page = items.filter((i) => i.id > after).slice(0, 30);
        return Response.json({ items: page, next: page.length === 30 ? page.at(-1)!.id : null });
      }
      if (url.endsWith("/api/internal/link-checks")) {
        reports.push((JSON.parse(String(init?.body)) as { results: unknown[] }).results.length);
        return Response.json({ saved: 1 });
      }
      return new Response("", { status: url === "https://gone" ? 404 : 200 });
    };
    const counts = await checkAllLinks({ apiUrl: "https://grantchi.uz/", secret: "s", fetchImpl });
    expect(counts).toEqual({ ok: 44, broken: 1, unknown: 0 });
    expect(reports).toEqual([40, 5]);
  });
});
