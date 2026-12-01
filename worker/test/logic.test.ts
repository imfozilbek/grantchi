import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module shared with the Mini App
import { daysLeft, dueLabel, filterItems, forYou, matchScore, safeUrl, urgent } from "../public/app/logic.js";

const now = new Date(2027, 0, 10, 12); // 10 January 2027, local time
const item = (o: Record<string, unknown> = {}) => ({
  id: 1, title: "GKS", type: "scholarship", countries: ["KR"], deadline: "2027-02-01",
  levels: ["master"], eligibility: "all", funding: "full", summary: "", fields: [], ...o,
});

describe("deadlines", () => {
  it("counts days and labels them", () => {
    expect(daysLeft("2027-01-11", now)).toBe(1);
    expect(daysLeft(null, now)).toBeNull();
    expect(dueLabel("2027-01-10", now)).toBe("Bugun oxirgi kun");
    expect(dueLabel("2027-01-11", now)).toBe("Ertaga oxirgi kun");
    expect(dueLabel("2027-01-20", now)).toBe("10 kun qoldi");
    expect(dueLabel("2027-03-05", now)).toBe("5-mart 2027");
    expect(dueLabel("2027-01-01", now)).toBe("Muddati o‘tgan");
  });
});

describe("matching", () => {
  const profile = { level: "master", countries: ["KR"], fields: [] };
  it("scores fit and excludes wrong level or closed eligibility", () => {
    expect(matchScore(item(), profile)).toBe(3 + 2 + 1);
    expect(matchScore(item({ levels: ["bachelor"] }), profile)).toBe(-1);
    expect(matchScore(item({ eligibility: "not_eligible" }), profile)).toBe(-1);
    expect(matchScore(item({ levels: [] }), profile)).toBe(3);
    expect(matchScore(item({ countries: ["DE"] }), { ...profile, countries: ["EU"] })).toBe(3 + 2 + 1);
  });
  it("orders picks by fit, then deadline, and skips locked or past items", () => {
    const items = [
      item({ id: 1, countries: ["TR"], deadline: "2027-01-15" }),
      item({ id: 2 }),
      item({ id: 3, locked: true }),
      item({ id: 4, deadline: "2027-01-01" }),
      item({ id: 5, levels: ["phd"] }),
    ];
    expect(forYou(items, profile, now).map((i: { id: number }) => i.id)).toEqual([2, 1]);
    expect(urgent(items, profile, now)?.id).toBe(1);
  });
});

describe("filters and links", () => {
  it("filters by type group and text", () => {
    const items = [item({ id: 1 }), item({ id: 2, type: "hackathon", title: "AI Hack", countries: ["ONLINE"] })];
    expect(filterItems(items, { filter: "contest" }).map((i: { id: number }) => i.id)).toEqual([2]);
    expect(filterItems(items, { query: "koreya" }).map((i: { id: number }) => i.id)).toEqual([1]);
  });
  it("only lets http(s) links out", () => {
    expect(safeUrl("https://a.org/x")).toBe("https://a.org/x");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
  });
});
