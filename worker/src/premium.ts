import { authUser, upsertUser } from "./app.js";
import { HttpError, type Env, nowIso } from "./http.js";
import { answerPreCheckout, botApi, sendMessage } from "./telegram.js";

/** Premium is sold as a 30-day Telegram Stars subscription (the only way to sell digital goods inside Telegram). */
export const SUBSCRIPTION_PERIOD_S = 30 * 24 * 3600;
const PAYLOAD = "premium-30d";

/** Price in Stars, or null while payments are off (PREMIUM_STARS unset). */
export function premiumPrice(env: Env): number | null {
  const n = Number(env.PREMIUM_STARS);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** POST /api/me/premium/invoice — a Stars subscription link the Mini App opens with openInvoice. */
export async function createInvoice(request: Request, env: Env) {
  const tg = await authUser(request, env, true);
  const price = premiumPrice(env);
  if (!price || !env.BOT_TOKEN) throw new HttpError(503, "payments_off");
  await upsertUser(env, tg);
  const res = await botApi<string>(env.BOT_TOKEN, "createInvoiceLink", {
    title: "Grantchi Premium",
    description: "Barcha imkoniyatlar darhol, cheklovsiz saqlash va eslatmalar. 30 kun, avtomatik yangilanadi.",
    payload: PAYLOAD,
    currency: "XTR",
    prices: [{ label: "30 kun", amount: price }],
    subscription_period: SUBSCRIPTION_PERIOD_S,
  });
  if (!res.ok || !res.result) throw new HttpError(502, `telegram: ${res.description ?? "error"}`);
  return { link: res.result, stars: price };
}

export interface PreCheckout {
  id: string;
  from: { id: number };
  currency: string;
  total_amount: number;
  invoice_payload: string;
}

/** Telegram asks before charging: accept only our own Premium invoice at the current price. */
export async function onPreCheckout(env: Env, q: PreCheckout) {
  const price = premiumPrice(env);
  const ok = !!price && q.invoice_payload === PAYLOAD && q.currency === "XTR" && q.total_amount === price;
  await answerPreCheckout(env.BOT_TOKEN!, q.id, ok, ok ? undefined : "To‘lov hozir qabul qilinmaydi. Keyinroq urinib ko‘ring.");
}

export interface SuccessfulPayment {
  currency: string;
  total_amount: number;
  invoice_payload: string;
  subscription_expiration_date?: number;
  telegram_payment_charge_id: string;
}

/** A first payment or a renewal: Premium runs until the subscription's expiry (or 30 days on). */
export async function onSuccessfulPayment(env: Env, userId: number, p: SuccessfulPayment, now = new Date()) {
  if (p.invoice_payload !== PAYLOAD || p.currency !== "XTR") return;
  const until = p.subscription_expiration_date
    ? new Date(p.subscription_expiration_date * 1000).toISOString()
    : new Date(now.getTime() + SUBSCRIPTION_PERIOD_S * 1000).toISOString();
  await env.DB.prepare("UPDATE users SET premium_until = MAX(COALESCE(premium_until, ''), ?), updated_at = ? WHERE id = ?")
    .bind(until, nowIso(), userId)
    .run();
  await sendMessage(env.BOT_TOKEN!, userId, `Premium faollashdi — ${until.slice(0, 10)} gacha. Rahmat!\n\nYangi imkoniyatlar endi darhol ochiladi.`);
}
