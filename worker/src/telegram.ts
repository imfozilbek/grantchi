import { HttpError } from "./http.js";

export interface TelegramUser {
  id: number;
  first_name?: string;
  username?: string;
}

const enc = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Max age of Mini App launch data. Telegram re-signs it on every launch. */
const MAX_AGE_S = 24 * 3600;

/**
 * Checks Telegram Mini App init data (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 * secret = HMAC_SHA256("WebAppData", bot_token), hash = HMAC_SHA256(secret, data_check_string).
 */
export async function verifyInitData(initData: string, botToken: string, now = Date.now()): Promise<TelegramUser> {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) throw new HttpError(401, "no hash");
  params.delete("hash");
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  const expected = hex(await hmac(secret, dataCheck));
  const a = enc.encode(expected);
  const b = enc.encode(hash.toLowerCase());
  if (a.length !== b.length || !crypto.subtle.timingSafeEqual(a, b)) throw new HttpError(401, "bad signature");

  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || now / 1000 - authDate > MAX_AGE_S) throw new HttpError(401, "init data expired");
  let user: TelegramUser;
  try {
    user = JSON.parse(params.get("user") ?? "") as TelegramUser;
  } catch {
    throw new HttpError(401, "no user");
  }
  if (!Number.isSafeInteger(user.id)) throw new HttpError(401, "no user");
  return user;
}

/** Same signing, for tests and tools. */
export async function signInitData(fields: Record<string, string>, botToken: string): Promise<string> {
  const params = new URLSearchParams(fields);
  const dataCheck = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = await hmac(enc.encode("WebAppData"), botToken);
  params.set("hash", hex(await hmac(secret, dataCheck)));
  return params.toString();
}

export interface InlineButton {
  text: string;
  url?: string;
  web_app?: { url: string };
  callback_data?: string;
}

/** One Bot API call. Each call is one external request: callers keep a call under 50. */
export async function botApi<T = unknown>(token: string, method: string, body: Record<string, unknown>): Promise<{ ok: boolean; result?: T; error_code?: number; description?: string }> {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as { ok: boolean; result?: T; error_code?: number; description?: string };
}

export function sendMessage(token: string, chatId: number, text: string, buttons?: InlineButton[][]) {
  return botApi(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function answer(token: string, callbackQueryId: string, text?: string) {
  return botApi(token, "answerCallbackQuery", { callback_query_id: callbackQueryId, ...(text ? { text } : {}) });
}

export function answerPreCheckout(token: string, id: string, ok: boolean, errorMessage?: string) {
  return botApi(token, "answerPreCheckoutQuery", { pre_checkout_query_id: id, ok, ...(errorMessage ? { error_message: errorMessage } : {}) });
}
