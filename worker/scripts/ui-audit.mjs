// UI audit (UI UX Pro Max rules): contrast 4.5:1, 44px touch targets, labels, headings, no horizontal scroll,
// on every screen at 375px in light and dark. Usage: node scripts/ui-audit.mjs ./public (needs Playwright + Chromium).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire("/opt/node-tools/node_modules/");
const { chromium } = require("playwright");
const root = process.argv[2];
const srv = createServer(async (q, r) => { let p = new URL(q.url, "http://x").pathname; if (p.endsWith("/")) p += "index.html";
  try { const b = await readFile(root + p); r.writeHead(200, { "content-type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : "text/html" }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const items = [
  { id: 1, title: "Global Korea Scholarship (GKS) 2027 — magistratura", type: "scholarship", countries: ["KR"], deadline: d(12), approvedAt: "2026-11-01", summary: "Koreya hukumati to‘liq grant beradi.", levels: ["master"], fields: [], eligibility: "all", funding: "full", requirements: ["Bakalavr diplomi"], documents: ["Pasport", "Diplom"], officialUrl: "https://example.org", checkedAt: "2026-11-30T10:00:00Z" },
  { id: 3, title: "Yangi stipendiya", type: "scholarship", countries: ["TR"], deadline: d(60), approvedAt: "2026-11-30", locked: true },
];
const me = { user: { id: 1, firstName: "Dilnoza", level: "master", countries: ["KR"], fields: [], premium: false, botStarted: false }, saved: [{ opportunityId: 1, status: "preparing", docsDone: [0], updatedAt: "2026-11-30" }], limits: { freeSaved: 3, freeDelayDays: 7 }, premiumStars: null };
const adminItems = { items: [{ id: 5, status: "draft", sourceId: "opportunitydesk", sourceUrl: "https://x", collectedAt: "2026-12-01T00:00:00Z", provider: "groq", model: "m", needsCheck: ["no_deadline"], card: { title_uz: "Loeb Fellowship", summary_uz: "Qisqacha", type: "fellowship", deadline: null, eligibility: "all", funding: "full", requirements_uz: [], documents_uz: [], official_url: null }, reviewedAt: null, reviewedBy: null, linkStatus: null }], nextCursor: null };

const pages = [
  ["app-home", "/app/#/"], ["app-catalog", "/app/#/catalog"], ["app-card", "/app/#/o/1"], ["app-locked", "/app/#/o/3"],
  ["app-saved", "/app/#/saved"], ["app-profile", "/app/#/profile"], ["app-premium", "/app/#/premium"], ["app-guides", "/app/#/guides"], ["app-guide", "/app/#/g/motivatsion-xat"], ["landing", "/"], ["admin", "/admin/"], ["admin-sources", "/admin/#sources"], ["admin-guides", "/admin/#guides"],
];
const browser = await chromium.launch();
const report = {};
for (const theme of ["light", "dark"]) {
  for (const [name, path] of pages) {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, colorScheme: theme });
    const page = await ctx.newPage();
    await page.addInitScript((t) => { window.Telegram = { WebApp: { initData: "auth_date=1&hash=x", initDataUnsafe: {}, colorScheme: t, ready() {}, expand() {}, onEvent() {}, HapticFeedback: { impactOccurred() {} } } }; }, theme);
    await page.route("**/*", (route) => { const u = route.request().url();
      if (u.includes("telegram.org") || u.includes("fonts.g")) return route.fulfill({ body: "" });
      if (u.includes("/api/catalog")) return route.fulfill({ json: { tier: "free", freeDelayDays: 7, items, stories: [{ id: 1, author: "Malika", program: "GKS", year: 2026, text: "Motivatsion xatni erta boshlang." }] } });
      if (u.endsWith("/api/me")) return route.fulfill({ json: me });
      if (u.includes("/api/admin/opportunities")) return route.fulfill({ json: adminItems });
      if (u.includes("/api/admin/sources")) return route.fulfill({ json: { items: [
        { id: "globalsouth", name: "Global South Opportunities", url: "https://www.globalsouthopportunities.com/feed/", lastOkAt: "2026-11-02T00:00:00Z", lastItems: 10, lastError: "globalsouth: not an RSS or Atom feed", lastErrorAt: "2026-12-22T00:00:00Z", failures: 6, checkedAt: "2026-12-22T00:00:00Z" },
        { id: "grantlar", name: "Grantlar.uz", url: "https://grantlar.uz/feed/", lastOkAt: "2026-12-22T00:00:00Z", lastItems: 10, lastError: null, lastErrorAt: null, failures: 0, checkedAt: "2026-12-22T00:00:00Z" }] } });
      if (u.includes("/api/admin/me")) return route.fulfill({ json: { email: "m" } });
      return route.continue(); });
    await page.goto(base + path); await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
      const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { let e = el; while (e) { const s = getComputedStyle(e); const c = parse(s.backgroundColor); if (s.backgroundImage !== "none" && !c?.a) return null; if (c && c.a > 0.5) return c; e = e.parentElement; } return { r: 255, g: 255, b: 255, a: 1 }; };
      const visible = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0" && !el.closest("[hidden]"); };
      const contrast = [];
      for (const el of document.querySelectorAll("body *")) {
        if (!visible(el) || el.closest("svg")) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own && !(el.matches("input,select,textarea") && (el.value || el.placeholder))) continue;
        const s = getComputedStyle(el); const fg = parse(s.color); const bg = bgOf(el); if (!fg || !bg) continue;
        const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const size = parseFloat(s.fontSize); const bold = Number(s.fontWeight) >= 700; const large = size >= 24 || (bold && size >= 18.66);
        const need = large ? 3 : 4.5;
        if (ratio < need) contrast.push(`${ratio.toFixed(2)} <${need} "${(el.value || el.placeholder || el.textContent).trim().slice(0, 40)}" ${s.color} on rgb(${bg.r},${bg.g},${bg.b})`);
      }
      const small = [];
      for (const el of document.querySelectorAll("a[href], button, input:not([type=hidden]), select, textarea, label")) {
        if (!visible(el)) continue;
        if (el.matches("input[type=checkbox],input[type=radio]") && el.closest("label")) continue;
        if (el.tagName === "LABEL" && !el.querySelector("input[type=checkbox],input[type=radio]")) continue;
        if (el.tagName === "A" && getComputedStyle(el).display === "inline" && el.closest("p,span,li")) continue; // inline text links: 24px rule
        const b = el.getBoundingClientRect();
        if (b.height < 44 && !(el.matches("input[type=checkbox],input[type=radio]"))) small.push(`${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute("aria-label") || el.placeholder || "").trim().slice(0, 30)}" ${Math.round(b.width)}x${Math.round(b.height)}`);
      }
      const unlabeled = [...document.querySelectorAll("button, a[href]")].filter((el) => visible(el) && !el.textContent.trim() && !el.getAttribute("aria-label")).map((el) => el.outerHTML.slice(0, 60));
      const inputs = [...document.querySelectorAll("input:not([type=hidden]), select, textarea")].filter((el) => visible(el) && !el.closest("label") && !el.getAttribute("aria-label") && !(el.id && document.querySelector(`label[for="${el.id}"]`))).map((el) => el.outerHTML.slice(0, 60));
      const heads = [...document.querySelectorAll("h1,h2,h3,h4")].filter(visible).map((h) => Number(h.tagName[1]));
      const skips = heads.filter((h, i) => i > 0 && h - heads[i - 1] > 1).length + (heads.length && heads[0] !== 1 ? 1 : 0);
      return { contrast: [...new Set(contrast)].slice(0, 8), small: [...new Set(small)].slice(0, 8), unlabeled, inputs, headings: heads.join(","), headingIssues: skips, hscroll: document.documentElement.scrollWidth > innerWidth };
    });
    report[`${theme}:${name}`] = r;
    await ctx.close();
  }
}
for (const [k, v] of Object.entries(report)) {
  const issues = [];
  if (v.contrast.length) issues.push("contrast: " + v.contrast.join(" | "));
  if (v.small.length) issues.push("small: " + v.small.join(" | "));
  if (v.unlabeled.length) issues.push("unlabeled: " + v.unlabeled.join(" | "));
  if (v.inputs.length) issues.push("inputs: " + v.inputs.join(" | "));
  if (v.headingIssues) issues.push(`headings: ${v.headings}`);
  if (v.hscroll) issues.push("HORIZONTAL SCROLL");
  console.log(`${k}: ${issues.length ? "\n  " + issues.join("\n  ") : "ok"}`);
}
await browser.close(); srv.close();
