// Plays a user and the bot against the local Worker and checks the answers.
// Usage: node checks.mjs <base-url> <screenshot-dir>
import { createRequire } from "node:module";
import { initData } from "./user.mjs";

const [B = "http://localhost:8787", shots] = process.argv.slice(2);
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed++;
};
const auth = { authorization: `tma ${initData()}` };
const call = async (path, init = {}) => {
  const r = await fetch(B + path, { ...init, headers: { ...auth, "content-type": "application/json", ...(init.headers ?? {}) } });
  return [r.status, await r.json().catch(() => null)];
};

const catalog = await (await fetch(`${B}/api/catalog`)).json();
const open = catalog.items.filter((i) => !i.locked);
const locked = catalog.items.filter((i) => i.locked);
check("catalog has approved cards", catalog.items.length >= 4, `${catalog.items.length} cards`);
check("new cards are locked on the free tier", locked.length > 0 && locked.every((i) => !i.summary), `${locked.length} locked`);
check("older cards are open with details", open.length > 0 && open.every((i) => i.summary), `${open.length} open`);

check("forged initData is refused", (await fetch(`${B}/api/me`, { headers: { authorization: "tma user=%7B%7D&hash=00" } })).status === 401);
const [meStatus, me] = await call("/api/me");
check("signed user gets a profile", meStatus === 200 && me.user.id === 777001);
const [pStatus] = await call("/api/me/profile", { method: "PUT", body: JSON.stringify({ level: "master", countries: ["TR"], fields: [] }) });
check("profile saves", pStatus === 200);

const results = [];
for (const it of open.slice(0, 4)) results.push((await call("/api/me/saved", { method: "POST", body: JSON.stringify({ opportunityId: it.id, status: "interested" }) }))[0]);
check("free tier saves 3 and refuses the 4th", results.slice(0, 3).every((s) => s === 200) && (open.length < 4 || results[3] === 402), results.join(","));

const update = { update_id: 1, message: { message_id: 1, date: 0, chat: { id: 777001, type: "private" }, from: { id: 777001, first_name: "Dilnoza", is_bot: false }, text: `/start o${open[0].id}` } };
const hook = (secret) => fetch(`${B}/api/bot/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": secret }, body: JSON.stringify(update) });
check("bot webhook accepts its secret", (await hook("local-hook")).status === 200);
check("bot webhook refuses a wrong secret", (await hook("wrong")).status === 401);

if (shots) {
  const { chromium } = createRequire("/opt/node-tools/node_modules/")("playwright");
  const stub = `window.Telegram={WebApp:{initData:${JSON.stringify(initData())},initDataUnsafe:{},colorScheme:"light",themeParams:{},ready(){},expand(){},onEvent(){},openLink(){},openTelegramLink(){},openInvoice(){},HapticFeedback:{impactOccurred(){}}}};`;
  const browser = await chromium.launch();
  const errors = [];
  for (const [name, hash] of [["home", "#/"], ["catalog", "#/catalog"], ["card-open", `#/o/${open[0].id}`], ["card-locked", `#/o/${locked[0]?.id ?? open[0].id}`], ["saved", "#/saved"], ["guide", "#/g/reja"]]) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    await page.route("https://telegram.org/**", (r) => r.fulfill({ contentType: "text/javascript", body: stub }));
    await page.route("https://fonts.g*/**", (r) => r.fulfill({ body: "" }));
    await page.goto(`${B}/app/${hash}`);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${shots}/${name}.png` });
    await ctx.close();
  }
  await browser.close();
  check("Mini App screens open without errors", errors.length === 0, errors.join("; ") || `screenshots in ${shots}`);
}

process.exit(failed ? 1 : 0);
