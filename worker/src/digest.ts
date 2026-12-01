import { buildCatalog, isPremium, type CatalogItem } from "./app.js";
import { formatDate } from "./bot.js";
import type { Env } from "./http.js";
import { escapeHtml, sendMessage } from "./telegram.js";
// @ts-expect-error plain JS module shared with the Mini App
import { forYou } from "../public/app/logic.js";

/** Monday (UTC) of the week containing `at`, as YYYY-MM-DD. */
export function weekOf(at: Date): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Digest goes out on Mondays from 05:00 UTC (10:00 Tashkent), in batches, until every user has it. */
export const isDigestTime = (at: Date) => at.getUTCDay() === 1 && at.getUTCHours() >= 5;

interface DigestUser {
  id: number;
  level: string | null;
  countries: string;
  fields: string;
  premium_until: string | null;
}

/**
 * What a user gets this week: opportunities that became visible to them in the last 7 days
 * (new for Premium, newly unlocked for free users), best fits first.
 */
export function pickForDigest(items: CatalogItem[], user: DigestUser, now: Date): CatalogItem[] {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const twoWeeksAgo = new Date(now.getTime() - 14 * 86_400_000).toISOString();
  const premium = isPremium(user, now.toISOString());
  const fresh = items.filter((i) => !i.locked && (premium ? i.approvedAt > weekAgo : i.approvedAt > twoWeeksAgo && i.approvedAt <= weekAgo));
  const profile = { level: user.level, countries: JSON.parse(user.countries) as string[], fields: JSON.parse(user.fields) as string[] };
  return (forYou(fresh, profile, now, 3) as CatalogItem[]);
}

/** Sends this week's digest to at most `budget` users. Returns how many messages went out. */
export async function sendDigestBatch(env: Env, now: Date, budget: number): Promise<number> {
  if (!env.BOT_TOKEN || budget <= 0) return 0;
  const week = weekOf(now);
  const users = (
    await env.DB.prepare(
      `SELECT id, level, countries, fields, premium_until FROM users
       WHERE bot_started = 1 AND (digest_week IS NULL OR digest_week < ?) ORDER BY id LIMIT ?`,
    )
      .bind(week, budget)
      .all<DigestUser>()
  ).results;
  if (!users.length) return 0;

  const tiers = { free: null as CatalogItem[] | null, premium: null as CatalogItem[] | null };
  const catalogFor = async (tier: "free" | "premium") => (tiers[tier] ??= (await buildCatalog(env, tier, now)).items);
  const appUrl = env.APP_URL ?? "https://grantchi.uz/app/";

  let sent = 0;
  const blocked: number[] = [];
  for (const u of users) {
    const picks = pickForDigest(await catalogFor(isPremium(u, now.toISOString()) ? "premium" : "free"), u, now);
    if (!picks.length) continue; // nothing new that fits: no message this week
    const lines = picks.map((p, n) => `${n + 1}. ${escapeHtml(p.title)}${p.deadline ? ` — ${formatDate(p.deadline)}` : ""}`);
    const res = await sendMessage(env.BOT_TOKEN, u.id, `<b>Bu hafta siz uchun ${picks.length} ta yangi imkoniyat</b>\n\n${lines.join("\n")}`, [
      [{ text: "Ilovada ko‘rish", web_app: { url: appUrl } }],
    ]);
    if (res.ok) sent++;
    else if (res.error_code === 403) blocked.push(u.id);
  }

  const mark = env.DB.prepare("UPDATE users SET digest_week = ? WHERE id = ?");
  await env.DB.batch([
    ...users.map((u) => mark.bind(week, u.id)),
    ...blocked.map((id) => env.DB.prepare("UPDATE users SET bot_started = 0 WHERE id = ?").bind(id)),
  ]);
  return sent;
}
