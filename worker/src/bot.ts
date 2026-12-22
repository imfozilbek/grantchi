import { upsertUser } from "./app.js";
import { HttpError, type Env, nowIso, readJson } from "./http.js";
import { onPreCheckout, onSuccessfulPayment, type PreCheckout, type SuccessfulPayment } from "./premium.js";
import { answer, botApi, escapeHtml, sendMessage, type InlineButton } from "./telegram.js";
// The same file the Mini App reads as a static asset; bundled here for channel posts.
import guides from "../public/app/guides.json";

interface Guide {
  id: string;
  title: string;
  minutes: number;
  summary: string;
  sections: { h?: string; p?: string[]; li?: string[] }[];
}

const appUrl = (env: Env, hash = "") => `${env.APP_URL ?? "https://grantchi.uz/app/"}${hash}`;
const openAppButton = (env: Env, text = "Ilovani ochish", hash = ""): InlineButton[] => [{ text, web_app: { url: appUrl(env, hash) } }];

interface Update {
  message?: {
    chat: { id: number; type: string };
    from?: { id: number; first_name?: string; username?: string };
    text?: string;
    successful_payment?: SuccessfulPayment;
  };
  callback_query?: { id: string; from: { id: number; first_name?: string; username?: string }; data?: string };
  pre_checkout_query?: PreCheckout;
}

/** POST /api/bot/webhook — Telegram calls it with the secret set in setWebhook. */
export async function webhook(request: Request, env: Env): Promise<void> {
  const secret = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!env.BOT_TOKEN || !env.BOT_WEBHOOK_SECRET) throw new HttpError(503, "bot is not configured");
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(secret)), crypto.subtle.digest("SHA-256", enc.encode(env.BOT_WEBHOOK_SECRET))]);
  if (!crypto.subtle.timingSafeEqual(a, b)) throw new HttpError(401, "unauthorized");

  const update = await readJson<Update>(request, 100_000);
  if (update.pre_checkout_query) {
    await onPreCheckout(env, update.pre_checkout_query);
  } else if (update.message?.successful_payment && update.message.from) {
    await onSuccessfulPayment(env, update.message.from.id, update.message.successful_payment);
  } else if (update.message?.from && update.message.chat.type === "private" && update.message.text) {
    await onMessage(env, update.message.from, update.message.text.trim());
  } else if (update.callback_query) {
    await onCallback(env, update.callback_query);
  }
}

async function onMessage(env: Env, from: { id: number; first_name?: string; username?: string }, text: string) {
  const token = env.BOT_TOKEN!;
  const [command, payload] = text.split(/\s+/, 2);
  const user = await upsertUser(env, from, { botStarted: true });

  switch (command?.replace(/@\w+$/, "")) {
    case "/start": {
      // Deep link from the channel: t.me/<bot>?start=o123 opens that card.
      const m = payload?.match(/^o(\d+)$/);
      if (m) {
        await sendMessage(token, from.id, "Imkoniyat haqida batafsil va hujjatlar ro‘yxati ilovada:", [openAppButton(env, "Kartani ochish", `#/o/${m[1]}`)]);
        return;
      }
      // t.me/<bot>?start=gcv opens a guide (free for everyone, the channel's articles).
      const g = payload?.match(/^g([a-z0-9-]{1,40})$/);
      if (g) {
        await sendMessage(token, from.id, "Qo‘llanma ilovada:", [openAppButton(env, "Qo‘llanmani ochish", `#/g/${g[1]}`)]);
        return;
      }
      const name = escapeHtml(user.first_name || "do‘stim");
      await sendMessage(
        token,
        from.id,
        `Salom, ${name}!\n\nGrantchi — stipendiya, grant, tanlov va amaliyotlar bir joyda, o‘zbek tilida.\n\n` +
          `• Profilingizga mos imkoniyatlar\n• Muddatdan 30, 7 va 1 kun oldin eslatma\n• Har bir dastur uchun hujjatlar ro‘yxati\n\nBoshlash uchun ilovani oching.`,
        [openAppButton(env)],
      );
      return;
    }
    case "/eslatmalar":
      await listReminders(env, from.id);
      return;
    case "/qollanmalar":
      await sendMessage(token, from.id, "Ariza tayyorlash bo‘yicha qo‘llanmalar: reja, motivatsion xat, tavsiya, CV, hujjatlar va firibgarlardan himoya.", [openAppButton(env, "Qo‘llanmalar", "#/guides")]);
      return;
    case "/profil":
      await sendMessage(token, from.id, "Daraja, soha va davlatlarni ilovada o‘zgartirasiz:", [openAppButton(env, "Profil", "#/profile")]);
      return;
    default:
      await sendMessage(token, from.id, "Buyruqlar:\n/start — boshlash\n/eslatmalar — yaqin muddatlar\n/qollanmalar — ariza bo‘yicha qo‘llanmalar\n/profil — profil", [openAppButton(env)]);
  }
}

async function listReminders(env: Env, userId: number) {
  const rows = (
    await env.DB.prepare(
      `SELECT o.id, o.title_uz, o.deadline FROM saved s JOIN opportunities o ON o.id = s.opportunity_id
       WHERE s.user_id = ? AND s.status IN ('saved', 'preparing') AND o.status = 'approved'
       ORDER BY s.updated_at DESC LIMIT 20`,
    )
      .bind(userId)
      .all<{ id: number; title_uz: string; deadline: string | null }>()
  ).results;
  if (!rows.length) {
    await sendMessage(env.BOT_TOKEN!, userId, "Hali saqlangan imkoniyat yo‘q. Ilovada kerakli dasturni saqlang — muddatini eslatib turamiz.", [openAppButton(env)]);
    return;
  }
  rows.sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const lines = rows.map((r) => `• ${escapeHtml(r.title_uz)} — ${r.deadline ? formatDate(r.deadline) : "muddat noma’lum"}`);
  await sendMessage(env.BOT_TOKEN!, userId, `<b>Yaqin muddatlar</b>\n\n${lines.join("\n")}`, [openAppButton(env, "Arizalarim", "#/saved")]);
}

async function onCallback(env: Env, cq: NonNullable<Update["callback_query"]>) {
  const token = env.BOT_TOKEN!;
  const m = cq.data?.match(/^sub:(\d+)$/);
  if (m) {
    await env.DB.prepare("UPDATE saved SET status = 'submitted', updated_at = ? WHERE user_id = ? AND opportunity_id = ?").bind(nowIso(), cq.from.id, Number(m[1])).run();
    await answer(token, cq.id, "Belgilandi: topshirildi. Omad!");
    return;
  }
  await answer(token, cq.id);
}

const MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d}-${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** Reminders sent per cron run: each is one external request (limit 50 per call). */
export const REMINDER_BATCH = 40;

interface DueRow {
  id: number;
  user_id: number;
  opportunity_id: number;
  days_before: number;
  title_uz: string;
  deadline: string | null;
  opp_status: string;
  saved_status: string | null;
  bot_started: number;
}

/** Sends due deadline reminders, at most REMINDER_BATCH per run, oldest first. Returns messages attempted (external requests made). */
export async function sendDueReminders(env: Env, now: Date): Promise<number> {
  if (!env.BOT_TOKEN) return 0;
  const due = (
    await env.DB.prepare(
      `SELECT r.id, r.user_id, r.opportunity_id, r.days_before, o.title_uz, o.deadline, o.status AS opp_status,
              s.status AS saved_status, u.bot_started
       FROM reminders r
       JOIN opportunities o ON o.id = r.opportunity_id
       JOIN users u ON u.id = r.user_id
       LEFT JOIN saved s ON s.user_id = r.user_id AND s.opportunity_id = r.opportunity_id
       WHERE r.sent_at IS NULL AND r.send_at <= ?
       ORDER BY r.send_at LIMIT ?`,
    )
      .bind(now.toISOString(), REMINDER_BATCH)
      .all<DueRow>()
  ).results;
  if (!due.length) return 0;

  let attempted = 0;
  const blocked = new Set<number>();
  for (const r of due) {
    const active = r.bot_started === 1 && r.opp_status === "approved" && (r.saved_status === "saved" || r.saved_status === "preparing");
    if (!active || blocked.has(r.user_id)) continue;
    const when = r.days_before === 1 ? "Ertaga oxirgi kun" : `${r.days_before} kun qoldi`;
    const res = await sendMessage(
      env.BOT_TOKEN,
      r.user_id,
      `<b>Muddat yaqin: ${when}</b>\n\n${escapeHtml(r.title_uz)}${r.deadline ? `\nMuddat: ${formatDate(r.deadline)}` : ""}`,
      [openAppButton(env, "Ochish", `#/o/${r.opportunity_id}`), [{ text: "Topshirdim", callback_data: `sub:${r.opportunity_id}` }]],
    );
    attempted++;
    if (!res.ok && res.error_code === 403) blocked.add(r.user_id); // the user blocked the bot
  }

  const now_ = now.toISOString();
  const markSent = env.DB.prepare("UPDATE reminders SET sent_at = ? WHERE id = ?");
  await env.DB.batch([
    ...due.map((r) => markSent.bind(now_, r.id)),
    ...[...blocked].map((id) => env.DB.prepare("UPDATE users SET bot_started = 0, updated_at = ? WHERE id = ?").bind(now_, id)),
  ]);
  return attempted;
}

/** One-time setup helper: point Telegram at the webhook (POST /api/internal/bot-setup). */
export async function setupBot(env: Env) {
  if (!env.BOT_TOKEN || !env.BOT_WEBHOOK_SECRET) throw new HttpError(503, "bot is not configured");
  const origin = new URL(appUrl(env)).origin;
  const results = await Promise.all([
    botApi(env.BOT_TOKEN, "setWebhook", {
      url: `${origin}/api/bot/webhook`,
      secret_token: env.BOT_WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query", "pre_checkout_query"],
      drop_pending_updates: true,
    }),
    botApi(env.BOT_TOKEN, "setMyCommands", {
      commands: [
        { command: "start", description: "Boshlash" },
        { command: "eslatmalar", description: "Yaqin muddatlar" },
        { command: "qollanmalar", description: "Ariza bo‘yicha qo‘llanmalar" },
        { command: "profil", description: "Profil" },
      ],
    }),
    botApi(env.BOT_TOKEN, "setChatMenuButton", { menu_button: { type: "web_app", text: "Grantchi", web_app: { url: appUrl(env) } } }),
  ]);
  return { ok: results.every((r) => r.ok), results: results.map((r) => r.description ?? "ok") };
}

const TYPE_LABELS: Record<string, string> = {
  scholarship: "Stipendiya", grant: "Grant", fellowship: "Fellowship", internship: "Amaliyot", exchange: "Almashinuv",
  competition: "Tanlov", hackathon: "Xakaton", olympiad: "Olimpiada", conference: "Konferensiya", summer_school: "Yozgi maktab",
  course: "Kurs", startup_program: "Startap dasturi", volunteering: "Volontyorlik", other: "Imkoniyat",
};
const FUNDING_LABELS: Record<string, string> = { full: "To‘liq moliyalash", partial: "Qisman moliyalash", none: "Moliyalashsiz" };

/** Channel post text for an approved card: short, with the facts people decide on. */
export function channelPost(card: { title_uz: string; type: string; summary_uz?: string; deadline: string | null; funding?: string; requirements_uz?: string[] }): string {
  const lines = [`<b>${escapeHtml(TYPE_LABELS[card.type] ?? "Imkoniyat")}: ${escapeHtml(card.title_uz)}</b>`, ""];
  if (card.summary_uz) lines.push(escapeHtml(card.summary_uz), "");
  const facts = [card.deadline ? `Muddat: ${formatDate(card.deadline)}` : "", card.funding ? FUNDING_LABELS[card.funding] ?? "" : ""].filter(Boolean);
  if (facts.length) lines.push(facts.map((f) => `• ${f}`).join("\n"));
  const req = (card.requirements_uz ?? []).slice(0, 3);
  if (req.length) lines.push("", "<b>Kimlar uchun:</b>", ...req.map((r) => `• ${escapeHtml(r)}`));
  lines.push("", "Hujjatlar ro‘yxati va muddat eslatmasi — botda.");
  return lines.join("\n");
}

/** POST /api/admin/opportunities/:id/post — sends an approved card to the channel with a deep link to the bot. */
export async function postToChannel(id: number, env: Env) {
  if (!env.BOT_TOKEN || !env.CHANNEL_ID || !env.BOT_USERNAME) throw new HttpError(503, "channel is not configured");
  const row = await env.DB.prepare("SELECT card FROM opportunities WHERE id = ? AND status = 'approved'").bind(id).first<{ card: string }>();
  if (!row) throw new HttpError(409, "only approved opportunities can be posted");
  const res = await botApi(env.BOT_TOKEN, "sendMessage", {
    chat_id: env.CHANNEL_ID,
    text: channelPost(JSON.parse(row.card)),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: "Batafsil va eslatma", url: `https://t.me/${env.BOT_USERNAME}?start=o${id}` }]] },
  });
  if (!res.ok) throw new HttpError(502, `telegram: ${res.description ?? "error"}`);
  return { posted: true };
}

/** Channel post for a guide: title, summary and the first few tips, with the rest in the bot. */
export function guidePost(g: Guide): string {
  const tips = g.sections.find((s) => s.li?.length)?.li?.slice(0, 3) ?? [];
  const lines = [`<b>Qo‘llanma: ${escapeHtml(g.title)}</b>`, "", escapeHtml(g.summary)];
  if (tips.length) lines.push("", ...tips.map((t) => `• ${escapeHtml(t)}`));
  lines.push("", `To‘liq qo‘llanma (${g.minutes} daqiqa) — botda, bepul.`);
  return lines.join("\n");
}

/** POST /api/admin/guides/:id/post — sends a guide teaser to the channel with a deep link to the bot. */
export async function postGuideToChannel(id: string, env: Env) {
  if (!env.BOT_TOKEN || !env.CHANNEL_ID || !env.BOT_USERNAME) throw new HttpError(503, "channel is not configured");
  const g = (guides as Guide[]).find((x) => x.id === id);
  if (!g) throw new HttpError(404, "no such guide");
  const res = await botApi(env.BOT_TOKEN, "sendMessage", {
    chat_id: env.CHANNEL_ID,
    text: guidePost(g),
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: "Qo‘llanmani o‘qish", url: `https://t.me/${env.BOT_USERNAME}?start=g${g.id}` }]] },
  });
  if (!res.ok) throw new HttpError(502, `telegram: ${res.description ?? "error"}`);
  return { posted: true };
}
